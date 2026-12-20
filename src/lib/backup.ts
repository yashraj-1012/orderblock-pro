import type { WatchlistItem, WatchlistAlert } from "./watchlist";
import type { JournalEntry } from "./trading-journal";

export type LocalBackup = {
  schemaVersion: 1;
  exportedAt: string;
  watchlist: WatchlistItem[];
  alerts: WatchlistAlert[];
  journal: JournalEntry[];
};

function isSymbol(value: unknown): value is string {
  return typeof value === "string" && /^[A-Z0-9._-]{1,30}$/.test(value);
}

export function parseLocalBackup(raw: string): LocalBackup {
  let value: unknown;
  try { value = JSON.parse(raw); }
  catch { throw new Error("Backup file is not valid JSON."); }
  if (!value || typeof value !== "object") throw new Error("Backup file has an invalid structure.");
  const backup = value as Record<string, unknown>;
  if (backup.schemaVersion !== 1 || !Array.isArray(backup.watchlist) ||
      !Array.isArray(backup.alerts) || !Array.isArray(backup.journal)) {
    throw new Error("Unsupported backup format or missing data sections.");
  }
  if (backup.watchlist.length > 5_000 || backup.alerts.length > 5_000 || backup.journal.length > 5_000) {
    throw new Error("Backup contains too many records.");
  }
  const watchlist = backup.watchlist.filter((item): item is WatchlistItem => {
    if (!item || typeof item !== "object") return false;
    const row = item as Record<string, unknown>;
    return isSymbol(row.symbol) && (row.direction === "above" || row.direction === "below") &&
      typeof row.threshold === "number" && Number.isFinite(row.threshold) && row.threshold > 0 &&
      typeof row.enabled === "boolean";
  });
  const alerts = backup.alerts.filter((item): item is WatchlistAlert => {
    if (!item || typeof item !== "object") return false;
    const row = item as Record<string, unknown>;
    return typeof row.id === "string" && isSymbol(row.symbol) &&
      (row.direction === "above" || row.direction === "below") &&
      typeof row.threshold === "number" && Number.isFinite(row.threshold) && row.threshold > 0 &&
      typeof row.lastPrice === "number" && Number.isFinite(row.lastPrice) && row.lastPrice > 0 &&
      typeof row.asOf === "number" && Number.isFinite(row.asOf);
  });
  const journal = backup.journal.filter((item): item is JournalEntry => {
    if (!item || typeof item !== "object") return false;
    const row = item as Record<string, unknown>;
    return typeof row.id === "string" && isSymbol(row.symbol) &&
      (row.side === "long" || row.side === "short") &&
      [row.entryPrice,row.exitPrice,row.quantity,row.fees,row.netPnl,row.openedAt,row.closedAt].every(
        number => typeof number === "number" && Number.isFinite(number),
      ) &&
      Number(row.entryPrice) > 0 && Number(row.exitPrice) > 0 && Number(row.quantity) > 0 &&
      Number(row.fees) >= 0 && Number(row.closedAt) >= Number(row.openedAt) &&
      typeof row.notes === "string" && (row.source === "manual" || row.source === "backtest");
  });
  if (watchlist.length !== backup.watchlist.length || alerts.length !== backup.alerts.length || journal.length !== backup.journal.length) {
    throw new Error("Backup contains invalid records. No data was imported.");
  }
  return {
    schemaVersion: 1,
    exportedAt: typeof backup.exportedAt === "string" ? backup.exportedAt : "",
    watchlist,
    alerts,
    journal,
  };
}
