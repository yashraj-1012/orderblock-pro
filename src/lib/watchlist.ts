export type PriceObservation = { symbol: string; lastPrice: number; asOf: number };

export type PriceAlertDirection = "above" | "below";
export type WatchlistItem = {
  symbol: string;
  direction: PriceAlertDirection;
  threshold: number;
  enabled: boolean;
};
export type WatchlistAlert = {
  id: string;
  symbol: string;
  direction: PriceAlertDirection;
  threshold: number;
  lastPrice: number;
  asOf: number;
};

export function evaluatePriceAlerts(
  watchlist: WatchlistItem[],
  rows: PriceObservation[],
): WatchlistAlert[] {
  const bySymbol = new Map(rows.map(row => [row.symbol.toUpperCase(), row]));
  const alerts: WatchlistAlert[] = [];
  for (const item of watchlist) {
    if (!item.enabled || !Number.isFinite(item.threshold) || item.threshold <= 0) continue;
    const row = bySymbol.get(item.symbol.toUpperCase());
    if (!row || !Number.isFinite(row.lastPrice) || !Number.isFinite(row.asOf)) continue;
    const triggered = item.direction === "above"
      ? row.lastPrice >= item.threshold
      : row.lastPrice <= item.threshold;
    if (!triggered) continue;
    alerts.push({
      id: [item.symbol.toUpperCase(), item.direction, item.threshold, row.asOf].join("|"),
      symbol: item.symbol.toUpperCase(),
      direction: item.direction,
      threshold: item.threshold,
      lastPrice: row.lastPrice,
      asOf: row.asOf,
    });
  }
  return alerts.sort((a, b) => b.asOf - a.asOf || a.symbol.localeCompare(b.symbol));
}
