import type { Candle } from "./order-block";

export type CandleInterval = "1m" | "5m" | "15m" | "30m" | "1h" | "1d" | "1w";
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const INTERVAL_MS: Record<CandleInterval, number> = {
  "1m": 60_000,
  "5m": 5 * 60_000,
  "15m": 15 * 60_000,
  "30m": 30 * 60_000,
  "1h": 60 * 60_000,
  "1d": DAY_MS,
  "1w": 7 * DAY_MS,
};

function median(values: number[]): number {
  const sorted = values.slice().sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function bucketStart(timestamp: number, interval: CandleInterval): number {
  const local = new Date(timestamp + IST_OFFSET_MS);
  if (interval === "1d") {
    return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - IST_OFFSET_MS;
  }
  if (interval === "1w") {
    const day = local.getUTCDay();
    const mondayOffset = (day + 6) % 7;
    return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - mondayOffset) - IST_OFFSET_MS;
  }
  const localDayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - IST_OFFSET_MS;
  const sessionStart = localDayStart + (9 * 60 + 15) * 60_000;
  const anchor = timestamp >= sessionStart ? sessionStart : localDayStart;
  return anchor + Math.floor((timestamp - anchor) / INTERVAL_MS[interval]) * INTERVAL_MS[interval];
}

/** Aggregates lower/equal timeframe OHLCV candles into NSE-aligned IST buckets. */
export function resampleCandles(candles: Candle[], interval: CandleInterval): Candle[] {
  if (!Array.isArray(candles) || candles.length === 0) return [];
  for (let i = 0; i < candles.length; i += 1) {
    const candle = candles[i];
    if (![candle.timestamp,candle.open,candle.high,candle.low,candle.close].every(Number.isFinite) ||
        candle.high < Math.max(candle.open,candle.close,candle.low) ||
        candle.low > Math.min(candle.open,candle.close,candle.high) ||
        (candle.volume !== undefined && (!Number.isFinite(candle.volume) || candle.volume < 0))) {
      throw new Error("Invalid candle at index " + i + ".");
    }
    if (i > 0 && candle.timestamp <= candles[i - 1].timestamp) {
      throw new Error("Candles must be sorted by strictly increasing timestamp.");
    }
  }
  const sourceStep = median(candles.slice(1).map((candle, index) => candle.timestamp - candles[index].timestamp));
  if (sourceStep > INTERVAL_MS[interval] && interval !== "1w") {
    throw new Error("Cannot upsample this dataset into a smaller candle interval.");
  }
  if (sourceStep > INTERVAL_MS[interval] && interval === "1w" && sourceStep > DAY_MS) {
    throw new Error("Cannot upsample this dataset into a smaller candle interval.");
  }

  const result: Candle[] = [];
  let currentBucket = -Infinity;
  for (const candle of candles) {
    const bucket = bucketStart(candle.timestamp, interval);
    let aggregate = result[result.length - 1];
    if (!aggregate || bucket !== currentBucket) {
      aggregate = {
        timestamp: bucket,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
        ...(candle.volume === undefined ? {} : { volume: candle.volume }),
      };
      result.push(aggregate);
      currentBucket = bucket;
    } else {
      aggregate.high = Math.max(aggregate.high, candle.high);
      aggregate.low = Math.min(aggregate.low, candle.low);
      aggregate.close = candle.close;
      if (candle.volume !== undefined) aggregate.volume = (aggregate.volume ?? 0) + candle.volume;
    }
  }
  return result;
}
