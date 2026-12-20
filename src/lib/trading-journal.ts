export type JournalSide = "long" | "short";
export type JournalSource = "manual" | "backtest";
export type JournalEntry = {
  id: string;
  symbol: string;
  side: JournalSide;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  fees: number;
  netPnl: number;
  openedAt: number;
  closedAt: number;
  notes: string;
  source: JournalSource;
};

export type JournalDraft = {
  id: string;
  symbol: string;
  side: JournalSide;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  fees?: number;
  openedAt: number;
  closedAt: number;
  notes?: string;
  source?: JournalSource;
};

export function createJournalEntry(draft: JournalDraft): JournalEntry {
  const symbol = draft.symbol.trim().toUpperCase();
  if (!/^[A-Z0-9._-]{1,30}$/.test(symbol)) throw new Error("Enter a valid stock symbol.");
  if (![draft.entryPrice, draft.exitPrice, draft.quantity].every(Number.isFinite) ||
      draft.entryPrice <= 0 || draft.exitPrice <= 0 || draft.quantity <= 0) {
    throw new Error("Entry price, exit price and quantity must be positive numbers.");
  }
  const fees = draft.fees ?? 0;
  if (!Number.isFinite(fees) || fees < 0) throw new Error("Fees must be a non-negative number.");
  if (!Number.isFinite(draft.openedAt) || !Number.isFinite(draft.closedAt) || draft.closedAt < draft.openedAt) {
    throw new Error("Trade dates must be valid and the exit cannot be before entry.");
  }
  const direction = draft.side === "long" ? 1 : -1;
  const netPnl = (draft.exitPrice - draft.entryPrice) * draft.quantity * direction - fees;
  return {
    id: draft.id,
    symbol,
    side: draft.side,
    entryPrice: draft.entryPrice,
    exitPrice: draft.exitPrice,
    quantity: draft.quantity,
    fees,
    netPnl,
    openedAt: draft.openedAt,
    closedAt: draft.closedAt,
    notes: (draft.notes ?? "").trim(),
    source: draft.source ?? "manual",
  };
}

export function summarizeJournal(entries: JournalEntry[]) {
  const wins = entries.filter(entry => entry.netPnl > 0);
  const losses = entries.filter(entry => entry.netPnl < 0);
  const netPnl = entries.reduce((sum, entry) => sum + entry.netPnl, 0);
  return {
    totalTrades: entries.length,
    wins: wins.length,
    losses: losses.length,
    breakeven: entries.length - wins.length - losses.length,
    netPnl,
    winRate: entries.length ? wins.length / entries.length * 100 : 0,
    totalFees: entries.reduce((sum, entry) => sum + entry.fees, 0),
  };
}
