import type { Candle, OrderBlock, StructureBreak } from "./order-block";
import type { FairValueGap } from "./fair-value-gap";
import type { LiquidityLevel } from "./liquidity";

export type StructureAlertType = "order-block-touch" | "BOS" | "CHoCH" | "liquidity-sweep" | "fvg-fill";
export type StructureAlert = {
  id: string;
  symbol: string;
  type: StructureAlertType;
  side: "bullish" | "bearish";
  timestamp: number;
  price: number;
  referenceId: string;
  message: string;
};

/** Builds events confirmed by the final candle only; it never reports future bars as current alerts. */
export function detectLatestStructureAlerts(
  symbol: string,
  candles: Candle[],
  blocks: OrderBlock[],
  breaks: StructureBreak[],
  liquidity: LiquidityLevel[],
  gaps: FairValueGap[],
): StructureAlert[] {
  if (!candles.length) return [];
  const lastIndex = candles.length - 1;
  const candle = candles[lastIndex];
  const normalizedSymbol = symbol.trim().toUpperCase();
  if (!normalizedSymbol) throw new Error("A symbol is required to create structure alerts.");
  const alerts: StructureAlert[] = [];
  const add = (type: StructureAlertType, side: StructureAlert["side"], referenceId: string, price: number, message: string) => {
    const id = [normalizedSymbol,type,referenceId,candle.timestamp].join("|");
    alerts.push({id,symbol:normalizedSymbol,type,side,timestamp:candle.timestamp,price,referenceId,message});
  };

  for (const block of blocks) {
    if (block.status === "invalidated" || block.detectedAtIndex >= lastIndex) continue;
    if (candle.low <= block.high && candle.high >= block.low) {
      add("order-block-touch",block.side === "demand" ? "bullish" : "bearish",block.id,
        Math.max(block.low,Math.min(block.high,candle.close)),
        (block.side === "demand" ? "Demand" : "Supply") + " order-block zone touched.");
    }
  }
  for (const item of breaks) {
    if (item.detectedAtIndex !== lastIndex) continue;
    add(item.classification,item.side,item.detectedAt + "|" + item.level,item.level,
      item.classification + " " + item.side + " structure break confirmed.");
  }
  for (const level of liquidity) {
    if (level.status !== "swept" || level.sweptAtIndex !== lastIndex) continue;
    add("liquidity-sweep",level.side === "sell-side" ? "bullish" : "bearish",level.id,level.price,
      (level.side === "buy-side" ? "Buy-side" : "Sell-side") + " liquidity swept.");
  }
  for (const gap of gaps) {
    if (gap.statusAtIndex !== lastIndex || gap.status === "open") continue;
    add("fvg-fill",gap.side,gap.id,gap.side === "bullish" ? gap.high : gap.low,
      (gap.status === "filled" ? "Fair value gap filled." : "Fair value gap partially filled."));
  }
  return alerts.sort((a,b)=>a.type.localeCompare(b.type)||a.price-b.price||a.id.localeCompare(b.id));
}
