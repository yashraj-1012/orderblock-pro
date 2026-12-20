import type { Candle } from "./order-block";

export type LiquiditySide = "buy-side" | "sell-side";
export type LiquidityStatus = "untouched" | "swept";
export type LiquidityLevel = {
  id: string;
  side: LiquiditySide;
  price: number;
  firstSwingIndex: number;
  lastSwingIndex: number;
  detectedAtIndex: number;
  detectedAt: number;
  touches: number;
  status: LiquidityStatus;
  sweptAtIndex?: number;
  sweptAt?: number;
};

export type LiquidityOptions = {
  swingLeft?: number;
  swingRight?: number;
  tolerancePercent?: number;
};

const defaults: Required<LiquidityOptions> = {
  swingLeft: 2,
  swingRight: 2,
  tolerancePercent: 0.15,
};

function validate(candles: Candle[], options: Required<LiquidityOptions>): void {
  if (options.swingLeft < 1 || options.swingRight < 1 ||
      !Number.isFinite(options.tolerancePercent) || options.tolerancePercent < 0) {
    throw new Error("Liquidity options must be valid positive swing windows and a non-negative tolerance.");
  }
  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    if (![c.timestamp,c.open,c.high,c.low,c.close].every(Number.isFinite) ||
        c.high < Math.max(c.open,c.close,c.low) || c.low > Math.min(c.open,c.close,c.high)) {
      throw new Error(`Invalid candle at index ${i}.`);
    }
    if (i > 0 && c.timestamp <= candles[i - 1].timestamp) {
      throw new Error("Candles must be sorted by strictly increasing timestamp.");
    }
  }
}

function pivots(candles: Candle[], left: number, right: number, high: boolean) {
  const result: { index: number; price: number }[] = [];
  for (let i = left; i < candles.length - right; i += 1) {
    const price = high ? candles[i].high : candles[i].low;
    let valid = true;
    for (let j = i - left; j <= i + right; j += 1) {
      if (j === i) continue;
      if (high ? candles[j].high >= price : candles[j].low <= price) { valid = false; break; }
    }
    if (valid) result.push({ index: i, price });
  }
  return result;
}

/** Equal-high/low pools and later wick-through, close-back sweeps. */
export function detectLiquidity(
  candles: Candle[],
  options: LiquidityOptions = {},
): LiquidityLevel[] {
  const config = { ...defaults, ...options };
  validate(candles, config);
  const levels: LiquidityLevel[] = [];

  const groups = [
    { side: "buy-side" as const, swings: pivots(candles, config.swingLeft, config.swingRight, true) },
    { side: "sell-side" as const, swings: pivots(candles, config.swingLeft, config.swingRight, false) },
  ];

  for (const group of groups) {
    const pools: { swings: { index: number; price: number }[]; price: number }[] = [];
    for (const swing of group.swings) {
      const pool = pools.find(item =>
        Math.abs(swing.price - item.price) / Math.max(Math.abs(item.price), 1e-9) * 100 <= config.tolerancePercent,
      );
      if (pool) {
        pool.swings.push(swing);
        pool.price = pool.swings.reduce((sum, item) => sum + item.price, 0) / pool.swings.length;
      } else {
        pools.push({ swings: [swing], price: swing.price });
      }
    }

    for (const pool of pools.filter(item => item.swings.length >= 2)) {
      const first = pool.swings[0];
      const last = pool.swings[pool.swings.length - 1];
      const detectedAtIndex = last.index + config.swingRight;
      if (detectedAtIndex >= candles.length) continue;
      const level: LiquidityLevel = {
        id: `${group.side}-${first.index}-${last.index}`,
        side: group.side,
        price: pool.price,
        firstSwingIndex: first.index,
        lastSwingIndex: last.index,
        detectedAtIndex,
        detectedAt: candles[detectedAtIndex].timestamp,
        touches: pool.swings.length,
        status: "untouched",
      };
      for (let i = detectedAtIndex + 1; i < candles.length; i += 1) {
        const candle = candles[i];
        const swept = group.side === "buy-side"
          ? candle.high > level.price && candle.close < level.price
          : candle.low < level.price && candle.close > level.price;
        if (swept) {
          level.status = "swept";
          level.sweptAtIndex = i;
          level.sweptAt = candle.timestamp;
          break;
        }
      }
      levels.push(level);
    }
  }
  return levels.sort((a,b) => a.detectedAt - b.detectedAt);
}
