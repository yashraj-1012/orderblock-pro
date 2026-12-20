import type { Candle } from "./order-block";

export type FairValueGapSide = "bullish" | "bearish";
export type FairValueGapStatus = "open" | "partially-filled" | "filled";

export type FairValueGap = {
  id: string;
  side: FairValueGapSide;
  low: number;
  high: number;
  firstCandleIndex: number;
  detectedAtIndex: number;
  detectedAt: number;
  gapSize: number;
  gapPercent: number;
  status: FairValueGapStatus;
  statusAtIndex: number;
};

export type FairValueGapOptions = {
  minGapPercent?: number;
};

export function detectFairValueGaps(
  candles: Candle[],
  options: FairValueGapOptions = {},
): FairValueGap[] {
  const minGapPercent = options.minGapPercent ?? 0;
  if (!Number.isFinite(minGapPercent) || minGapPercent < 0) {
    throw new Error("minGapPercent must be a finite, non-negative number.");
  }

  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    if ([c.timestamp, c.open, c.high, c.low, c.close].some((v) => !Number.isFinite(v))) {
      throw new Error(`Candle at index ${i} contains a non-finite value.`);
    }
    if (c.high < Math.max(c.open, c.close, c.low) || c.low > Math.min(c.open, c.close, c.high)) {
      throw new Error(`Candle at index ${i} has invalid OHLC values.`);
    }
    if (i > 0 && c.timestamp <= candles[i - 1].timestamp) {
      throw new Error("Candles must be sorted by strictly increasing timestamp.");
    }
  }

  const gaps: FairValueGap[] = [];
  for (let i = 2; i < candles.length; i += 1) {
    const first = candles[i - 2];
    const middle = candles[i - 1];
    const current = candles[i];
    // A three-candle FVG is a non-overlap between candle 1 and candle 3.
    const bullish = current.low > first.high && middle.close > middle.open;
    const bearish = current.high < first.low && middle.close < middle.open;
    if (!bullish && !bearish) continue;

    const side: FairValueGapSide = bullish ? "bullish" : "bearish";
    const low = bullish ? first.high : current.high;
    const high = bullish ? current.low : first.low;
    const gapSize = high - low;
    const midpoint = (high + low) / 2;
    const gapPercent = midpoint > 0 ? (gapSize / midpoint) * 100 : 0;
    if (gapPercent < minGapPercent) continue;

    const gap: FairValueGap = {
      id: `fvg-${side}-${first.timestamp}-${current.timestamp}`,
      side, low, high, firstCandleIndex: i - 2,
      detectedAtIndex: i, detectedAt: current.timestamp,
      gapSize, gapPercent, status: "open", statusAtIndex: i,
    };

    for (let j = i + 1; j < candles.length; j += 1) {
      const later = candles[j];
      const overlaps = later.low <= high && later.high >= low;
      if (!overlaps) continue;
      gap.statusAtIndex = j;
      const fullyFilled = bullish ? later.low <= low : later.high >= high;
      gap.status = fullyFilled ? "filled" : "partially-filled";
      if (fullyFilled) break;
    }
    gaps.push(gap);
  }
  return gaps;
}
