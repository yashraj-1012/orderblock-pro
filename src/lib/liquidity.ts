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

type Swing = { index: number; price: number };
type PoolState = {
  first: Swing;
  last: Swing;
  touches: number;
  price: number;
  detectedAtIndex: number;
  sweptAtIndex?: number;
  scanFromIndex: number;
};

function validate(candles: Candle[], options: Required<LiquidityOptions>): void {
  if (!Number.isInteger(options.swingLeft) || !Number.isInteger(options.swingRight) ||
      options.swingLeft < 1 || options.swingRight < 1 ||
      !Number.isFinite(options.tolerancePercent) || options.tolerancePercent < 0) {
    throw new Error("Liquidity options must be valid positive swing windows and a non-negative tolerance.");
  }
  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    if (![c.timestamp,c.open,c.high,c.low,c.close].every(Number.isFinite) ||
        c.high < Math.max(c.open,c.close,c.low) || c.low > Math.min(c.open,c.close,c.high)) {
      throw new Error("Invalid candle at index " + i + ".");
    }
    if (i > 0 && c.timestamp <= candles[i - 1].timestamp) {
      throw new Error("Candles must be sorted by strictly increasing timestamp.");
    }
  }
}

function pivots(candles: Candle[], left: number, right: number, high: boolean): Swing[] {
  const result: Swing[] = [];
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

function withinTolerance(price: number, reference: number, tolerancePercent: number): boolean {
  return Math.abs(price - reference) / Math.max(Math.abs(reference), 1e-9) * 100 <= tolerancePercent;
}

function isSwept(side: LiquiditySide, candle: Candle, price: number): boolean {
  return side === "buy-side"
    ? candle.high > price && candle.close < price
    : candle.low < price && candle.close > price;
}

function scanForSweep(
  pool: PoolState,
  side: LiquiditySide,
  candles: Candle[],
  throughIndex: number,
): void {
  if (pool.touches < 2 || pool.sweptAtIndex !== undefined) return;
  const end = Math.min(throughIndex, candles.length - 1);
  for (let i = pool.scanFromIndex; i <= end; i += 1) {
    if (isSwept(side, candles[i], pool.price)) {
      pool.sweptAtIndex = i;
      break;
    }
  }
  pool.scanFromIndex = end + 1;
}

/**
 * Builds equal-high/low pools as swings become confirmed in chronological order.
 * A pool becomes observable only after its second confirmed touch. Its price is
 * fixed from those first two touches; later pivots cannot reprice past sweeps.
 */
function detectSide(
  candles: Candle[],
  side: LiquiditySide,
  swings: Swing[],
  swingRight: number,
  tolerancePercent: number,
): LiquidityLevel[] {
  const provisional: PoolState[] = [];
  const confirmed: PoolState[] = [];

  for (const swing of swings) {
    const confirmationIndex = swing.index + swingRight;
    for (const pool of confirmed) scanForSweep(pool, side, candles, confirmationIndex);

    const eligible = provisional
      .filter(pool => withinTolerance(swing.price, pool.first.price, tolerancePercent))
      .sort((a, b) =>
        Math.abs(swing.price - a.first.price) - Math.abs(swing.price - b.first.price),
      );
    const firstTouch = eligible[0];

    if (firstTouch) {
      firstTouch.last = swing;
      firstTouch.touches = 2;
      firstTouch.price = (firstTouch.first.price + swing.price) / 2;
      firstTouch.detectedAtIndex = confirmationIndex;
      firstTouch.scanFromIndex = confirmationIndex + 1;
      confirmed.push(firstTouch);
      provisional.splice(provisional.indexOf(firstTouch), 1);
      continue;
    }

    const activeMatch = confirmed
      .filter(pool => pool.sweptAtIndex === undefined && withinTolerance(swing.price, pool.price, tolerancePercent))
      .sort((a, b) =>
        Math.abs(swing.price - a.price) - Math.abs(swing.price - b.price),
      )[0];
    if (activeMatch) {
      activeMatch.last = swing;
      activeMatch.touches += 1;
    } else {
      provisional.push({
        first: swing,
        last: swing,
        touches: 1,
        price: swing.price,
        detectedAtIndex: -1,
        scanFromIndex: candles.length,
      });
    }
  }

  for (const pool of confirmed) scanForSweep(pool, side, candles, candles.length - 1);

  return confirmed.map(pool => ({
    id: side + "-" + pool.first.index + "-" + pool.detectedAtIndex,
    side,
    price: pool.price,
    firstSwingIndex: pool.first.index,
    lastSwingIndex: pool.last.index,
    detectedAtIndex: pool.detectedAtIndex,
    detectedAt: candles[pool.detectedAtIndex].timestamp,
    touches: pool.touches,
    status: pool.sweptAtIndex === undefined ? "untouched" : "swept",
    ...(pool.sweptAtIndex === undefined ? {} : {
      sweptAtIndex: pool.sweptAtIndex,
      sweptAt: candles[pool.sweptAtIndex].timestamp,
    }),
  }));
}

/** Equal-high/low pools and later wick-through, close-back sweeps. */
export function detectLiquidity(
  candles: Candle[],
  options: LiquidityOptions = {},
): LiquidityLevel[] {
  const config = { ...defaults, ...options };
  validate(candles, config);
  const buy = detectSide(candles, "buy-side",
    pivots(candles, config.swingLeft, config.swingRight, true),
    config.swingRight, config.tolerancePercent);
  const sell = detectSide(candles, "sell-side",
    pivots(candles, config.swingLeft, config.swingRight, false),
    config.swingRight, config.tolerancePercent);
  return [...buy, ...sell].sort((a, b) => a.detectedAt - b.detectedAt);
}
