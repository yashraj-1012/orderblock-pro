export type Candle = {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
};

export type OrderBlockSide = "demand" | "supply";
export type OrderBlockStatus = "fresh" | "tested" | "mitigated" | "invalidated";

export type OrderBlock = {
  id: string;
  side: OrderBlockSide;
  low: number;
  high: number;
  originIndex: number;
  detectedAtIndex: number;
  originTime: number;
  detectedAt: number;
  breakLevel: number;
  status: OrderBlockStatus;
  statusAtIndex: number;
  strengthScore: number;
  strengthLabel: "weak" | "moderate" | "strong";
};

export type StructureBreak = {
  side: "bullish" | "bearish";
  classification: "BOS" | "CHoCH";
  trendAfterBreak: "bullish" | "bearish";
  level: number;
  swingIndex: number;
  detectedAtIndex: number;
  detectedAt: number;
};

export type DetectionOptions = {
  swingLeft?: number;
  swingRight?: number;
  lookback?: number;
  averageBodyPeriod?: number;
  displacementMultiplier?: number;
};

export type DetectionResult = {
  orderBlocks: OrderBlock[];
  structureBreaks: StructureBreak[];
};

const defaults: Required<DetectionOptions> = {
  swingLeft: 2,
  swingRight: 2,
  lookback: 12,
  averageBodyPeriod: 10,
  displacementMultiplier: 1.2,
};

function validateCandles(candles: Candle[]): void {
  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    const values = [c.timestamp, c.open, c.high, c.low, c.close];
    if (values.some((value) => !Number.isFinite(value))) {
      throw new Error(`Candle at index ${i} contains a non-finite value.`);
    }
    if (c.high < Math.max(c.open, c.close, c.low) || c.low > Math.min(c.open, c.close, c.high)) {
      throw new Error(`Candle at index ${i} has invalid OHLC values.`);
    }
    if (i > 0 && c.timestamp <= candles[i - 1].timestamp) {
      throw new Error("Candles must be sorted by strictly increasing timestamp.");
    }
  }
}

function isPivotHigh(candles: Candle[], index: number, left: number, right: number): boolean {
  const value = candles[index].high;
  for (let i = index - left; i <= index + right; i += 1) {
    if (i !== index && candles[i].high >= value) return false;
  }
  return true;
}

function isPivotLow(candles: Candle[], index: number, left: number, right: number): boolean {
  const value = candles[index].low;
  for (let i = index - left; i <= index + right; i += 1) {
    if (i !== index && candles[i].low <= value) return false;
  }
  return true;
}

function averageBody(candles: Candle[], endExclusive: number, period: number): number {
  const start = Math.max(0, endExclusive - period);
  const bodies = candles.slice(start, endExclusive).map((c) => Math.abs(c.close - c.open));
  if (bodies.length === 0) return 0;
  return bodies.reduce((sum, body) => sum + body, 0) / bodies.length;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Scores only data available at the break candle. Volume is omitted when
 * current or comparison-period volume is missing or unusable.
 */
function scoreDisplacement(
  candles: Candle[],
  detectionIndex: number,
  body: number,
  baseline: number,
  period: number,
): number {
  const displacementRatio = baseline > 0 ? body / baseline : 1;
  const displacement = clamp(displacementRatio / 2, 0, 1);
  const prior = candles.slice(Math.max(0, detectionIndex - period), detectionIndex);
  const volumesUsable = candles[detectionIndex].volume !== undefined &&
    candles[detectionIndex].volume! > 0 &&
    prior.length > 0 &&
    prior.every((c) => c.volume !== undefined && c.volume > 0);
  if (!volumesUsable) return Math.round(displacement * 100);
  const averageVolume = prior.reduce((sum, c) => sum + c.volume!, 0) / prior.length;
  const volumeRatio = candles[detectionIndex].volume! / averageVolume;
  const volume = clamp(volumeRatio / 2, 0, 1);
  return Math.round(displacement * 70 + volume * 30);
}

function strengthLabel(score: number): "weak" | "moderate" | "strong" {
  if (score >= 70) return "strong";
  if (score >= 40) return "moderate";
  return "weak";
}

/**
 * Finds candidate order blocks from confirmed swing breaks and displacement.
 * A swing is only usable after its right-hand confirmation candles have closed.
 * This function does not use future candles to decide when a block was detected.
 * The returned status reflects subsequent candles in the supplied history.
 */
export function detectOrderBlocks(
  candles: Candle[],
  options: DetectionOptions = {},
): DetectionResult {
  validateCandles(candles);
  const config = { ...defaults, ...options };
  if (
    config.swingLeft < 1 || config.swingRight < 1 || config.lookback < 1 ||
    config.averageBodyPeriod < 1 || config.displacementMultiplier <= 0
  ) {
    throw new Error("Detection options must be positive; swing windows must be at least 1.");
  }

  const orderBlocks: OrderBlock[] = [];
  const structureBreaks: StructureBreak[] = [];
  let latestHigh: { price: number; index: number } | undefined;
  let latestLow: { price: number; index: number } | undefined;
  let brokenHighIndex = -1;
  let brokenLowIndex = -1;
  let prevailingTrend: "bullish" | "bearish" | "neutral" = "neutral";

  for (let i = 0; i < candles.length; i += 1) {
    const pivotIndex = i - config.swingRight;
    if (pivotIndex >= config.swingLeft) {
      if (isPivotHigh(candles, pivotIndex, config.swingLeft, config.swingRight)) {
        latestHigh = { price: candles[pivotIndex].high, index: pivotIndex };
      }
      if (isPivotLow(candles, pivotIndex, config.swingLeft, config.swingRight)) {
        latestLow = { price: candles[pivotIndex].low, index: pivotIndex };
      }
    }

    const current = candles[i];
    const body = Math.abs(current.close - current.open);
    const baseline = averageBody(candles, i, config.averageBodyPeriod);
    const displaced = baseline === 0 || body >= baseline * config.displacementMultiplier;

    if (latestHigh && latestHigh.index !== brokenHighIndex && current.close > latestHigh.price) {
      const classification = prevailingTrend === "bearish" ? "CHoCH" : "BOS";
      prevailingTrend = "bullish";
      structureBreaks.push({
        side: "bullish", classification, trendAfterBreak: prevailingTrend,
        level: latestHigh.price, swingIndex: latestHigh.index,
        detectedAtIndex: i, detectedAt: current.timestamp,
      });
      brokenHighIndex = latestHigh.index;
      if (current.close > current.open && displaced) {
        const strengthScore = scoreDisplacement(candles, i, body, baseline, config.averageBodyPeriod);
        const start = Math.max(latestHigh.index + 1, i - config.lookback);
        for (let j = i - 1; j >= start; j -= 1) {
          const origin = candles[j];
          if (origin.close < origin.open) {
            orderBlocks.push({
              id: `demand-${origin.timestamp}-${current.timestamp}`,
              side: "demand", low: origin.low, high: origin.high,
              originIndex: j, detectedAtIndex: i, originTime: origin.timestamp,
              detectedAt: current.timestamp, breakLevel: latestHigh.price,
              status: "fresh", statusAtIndex: i,
              strengthScore, strengthLabel: strengthLabel(strengthScore),
            });
            break;
          }
        }
      }
    }

    if (latestLow && latestLow.index !== brokenLowIndex && current.close < latestLow.price) {
      const classification = prevailingTrend === "bullish" ? "CHoCH" : "BOS";
      prevailingTrend = "bearish";
      structureBreaks.push({
        side: "bearish", classification, trendAfterBreak: prevailingTrend,
        level: latestLow.price, swingIndex: latestLow.index,
        detectedAtIndex: i, detectedAt: current.timestamp,
      });
      brokenLowIndex = latestLow.index;
      if (current.close < current.open && displaced) {
        const strengthScore = scoreDisplacement(candles, i, body, baseline, config.averageBodyPeriod);
        const start = Math.max(latestLow.index + 1, i - config.lookback);
        for (let j = i - 1; j >= start; j -= 1) {
          const origin = candles[j];
          if (origin.close > origin.open) {
            orderBlocks.push({
              id: `supply-${origin.timestamp}-${current.timestamp}`,
              side: "supply", low: origin.low, high: origin.high,
              originIndex: j, detectedAtIndex: i, originTime: origin.timestamp,
              detectedAt: current.timestamp, breakLevel: latestLow.price,
              status: "fresh", statusAtIndex: i,
              strengthScore, strengthLabel: strengthLabel(strengthScore),
            });
            break;
          }
        }
      }
    }
  }

  for (const block of orderBlocks) {
    for (let i = block.detectedAtIndex + 1; i < candles.length; i += 1) {
      const candle = candles[i];
      const invalidated = block.side === "demand"
        ? candle.close < block.low
        : candle.close > block.high;
      if (invalidated) {
        block.status = "invalidated";
        block.statusAtIndex = i;
        break;
      }
      const overlaps = candle.low <= block.high && candle.high >= block.low;
      if (overlaps) {
        block.status = "mitigated";
        block.statusAtIndex = i;
      }
    }
  }

  return { orderBlocks, structureBreaks };
}
