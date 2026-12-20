import { detectFairValueGaps } from "./fair-value-gap";
import { detectLiquidity } from "./liquidity";
import { detectOrderBlocks, type Candle } from "./order-block";

export type ScannerInput = { symbol: string; candles: Candle[] };
export type ScannerRow = {
  symbol: string;
  lastPrice: number;
  asOf: number;
  candles: number;
  direction: "bullish" | "bearish" | "mixed";
  score: number;
  strongestBlock: number;
  latestStructure: "BOS" | "CHoCH" | "—";
  fvgCount: number;
  sweptPools: number;
  nearestZone: "demand" | "supply" | "—";
  distancePercent: number | null;
  zoneStatus: string;
};

export function normalizeSymbol(value: string): string {
  const symbol = value.trim().toUpperCase().replace(/\.(CSV)$/i, "").replace(/[^A-Z0-9&_-]/g, "");
  if (!symbol) throw new Error("A valid stock symbol is required.");
  return symbol;
}

/** Deterministic ranking of uploaded historical OHLC datasets; not a prediction. */
export function scanStocks(inputs: ScannerInput[]): ScannerRow[] {
  const seen = new Set<string>();
  const rows = inputs.map(({ symbol: rawSymbol, candles }) => {
    const symbol = normalizeSymbol(rawSymbol);
    if (seen.has(symbol)) throw new Error(`Duplicate symbol: ${symbol}.`);
    seen.add(symbol);
    if (candles.length < 8) throw new Error(`${symbol}: at least 8 candles are required for scanning.`);
    const { orderBlocks, structureBreaks } = detectOrderBlocks(candles);
    const gaps = detectFairValueGaps(candles);
    const liquidity = detectLiquidity(candles);
    const lastPrice = candles[candles.length - 1].close;
    const activeBlocks = orderBlocks.filter(block => block.status !== "invalidated");
    const strongestBlock = activeBlocks.reduce((best, block) => Math.max(best, block.strengthScore), 0);
    const latestBreak = structureBreaks[structureBreaks.length - 1];
    const bullishGaps = gaps.filter(gap => gap.side === "bullish" && gap.status !== "filled").length;
    const bearishGaps = gaps.filter(gap => gap.side === "bearish" && gap.status !== "filled").length;
    const bullishSweeps = liquidity.filter(level => level.side === "sell-side" && level.status === "swept").length;
    const bearishSweeps = liquidity.filter(level => level.side === "buy-side" && level.status === "swept").length;
    const bullishBlocks = activeBlocks.filter(block => block.side === "demand");
    const bearishBlocks = activeBlocks.filter(block => block.side === "supply");
    const nearestDemand = bullishBlocks.sort((a,b) => Math.abs(lastPrice-a.high)-Math.abs(lastPrice-b.high))[0];
    const nearestSupply = bearishBlocks.sort((a,b) => Math.abs(lastPrice-a.low)-Math.abs(lastPrice-b.low))[0];
    const demandDistance = nearestDemand ? Math.abs(lastPrice-nearestDemand.high)/lastPrice*100 : Infinity;
    const supplyDistance = nearestSupply ? Math.abs(lastPrice-nearestSupply.low)/lastPrice*100 : Infinity;
    const nearest = demandDistance <= supplyDistance ? nearestDemand : nearestSupply;
    const nearestZone: ScannerRow["nearestZone"] = nearest ? nearest.side : "—";
    const distancePercent = nearest ? Math.min(demandDistance,supplyDistance) : null;
    const bullishEvidence = (latestBreak?.side === "bullish" ? 2 : 0) + Math.min(bullishGaps,2) + Math.min(bullishSweeps,2) + (nearestZone === "demand" ? 1 : 0);
    const bearishEvidence = (latestBreak?.side === "bearish" ? 2 : 0) + Math.min(bearishGaps,2) + Math.min(bearishSweeps,2) + (nearestZone === "supply" ? 1 : 0);
    const direction: ScannerRow["direction"] = bullishEvidence > bearishEvidence ? "bullish" : bearishEvidence > bullishEvidence ? "bearish" : "mixed";
    const directional = Math.min(40, Math.max(bullishEvidence,bearishEvidence) * 8);
    const blockPoints = strongestBlock * 0.3;
    const proximityPoints = distancePercent === null ? 0 : Math.max(0, 10 - distancePercent * 2);
    const score = Math.round(Math.min(100, directional + blockPoints + proximityPoints));
    return {
      symbol, lastPrice, asOf: candles[candles.length-1].timestamp, candles: candles.length,
      direction, score, strongestBlock, latestStructure: latestBreak?.classification ?? "—",
      fvgCount: gaps.length, sweptPools: liquidity.filter(level=>level.status==="swept").length,
      nearestZone, distancePercent, zoneStatus: nearest?.status ?? "No active zone",
    };
  });
  return rows.sort((a,b) => b.score-a.score || a.symbol.localeCompare(b.symbol));
}
