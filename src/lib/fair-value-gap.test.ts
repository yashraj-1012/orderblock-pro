import { describe, expect, it } from "vitest";
import { detectFairValueGaps } from "./fair-value-gap";
import type { Candle } from "./order-block";

const candle = (i: number, open: number, high: number, low: number, close: number): Candle => ({
  timestamp: 1_700_000_000 + i * 60, open, high, low, close,
});

describe("detectFairValueGaps", () => {
  it("detects a bullish three-candle gap", () => {
    const result = detectFairValueGaps([
      candle(0, 100, 105, 99, 103),
      candle(1, 104, 112, 103, 110),
      candle(2, 111, 116, 108, 114),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ side: "bullish", low: 105, high: 108, status: "open" });
  });

  it("detects a bearish three-candle gap", () => {
    const result = detectFairValueGaps([
      candle(0, 110, 112, 105, 107),
      candle(1, 106, 108, 98, 100),
      candle(2, 99, 102, 94, 96),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ side: "bearish", low: 102, high: 105 });
  });

  it("tracks partial and full fills", () => {
    const base = [
      candle(0, 100, 105, 99, 103),
      candle(1, 104, 112, 103, 110),
      candle(2, 111, 116, 108, 114),
    ];
    expect(detectFairValueGaps([...base, candle(3, 110, 111, 106, 107)])[0].status)
      .toBe("partially-filled");
    expect(detectFairValueGaps([...base, candle(3, 107, 109, 103, 104)])[0].status)
      .toBe("filled");
  });

  it("filters gaps below the configured percentage", () => {
    const result = detectFairValueGaps([
      candle(0, 100, 105, 99, 103),
      candle(1, 104, 112, 103, 110),
      candle(2, 111, 116, 108, 114),
    ], { minGapPercent: 10 });
    expect(result).toHaveLength(0);
  });

  it("rejects non-chronological candles and invalid thresholds", () => {
    const data = [candle(0, 100, 105, 99, 103), candle(1, 104, 112, 103, 110)];
    expect(() => detectFairValueGaps([...data, data[0]])).toThrow("strictly increasing");
    expect(() => detectFairValueGaps(data, { minGapPercent: -1 })).toThrow("non-negative");
  });
});
