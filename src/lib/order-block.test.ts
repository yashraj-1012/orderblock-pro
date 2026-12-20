import { describe, expect, it } from "vitest";
import { detectOrderBlocks, type Candle } from "./order-block";

const candle = (index: number, open: number, high: number, low: number, close: number): Candle => ({
  timestamp: 1_700_000_000 + index * 60,
  open, high, low, close,
});

const bullishBreak: Candle[] = [
  candle(0, 9, 11, 8, 10),
  candle(1, 10, 13, 9, 12),
  candle(2, 12, 15, 10, 11),
  candle(3, 13, 14, 11, 12),
  candle(4, 14, 18, 13, 17),
];

const options = { swingLeft: 1, swingRight: 1, lookback: 5, averageBodyPeriod: 3, displacementMultiplier: 1 };

describe("detectOrderBlocks", () => {
  it("detects a demand block after a confirmed swing high is broken with displacement", () => {
    const result = detectOrderBlocks(bullishBreak, options);
    expect(result.structureBreaks).toHaveLength(1);
    expect(result.structureBreaks[0].side).toBe("bullish");
    expect(result.orderBlocks).toHaveLength(1);
    expect(result.orderBlocks[0]).toMatchObject({ side: "demand", low: 11, high: 14, status: "fresh" });
    expect(result.orderBlocks[0].detectedAtIndex).toBe(4);
  });

  it("marks a block mitigated when a later candle revisits its range", () => {
    const result = detectOrderBlocks([...bullishBreak, candle(5, 16, 17, 12, 15)], options);
    expect(result.orderBlocks[0].status).toBe("mitigated");
  });

  it("marks a demand block invalidated when a later candle closes below it", () => {
    const result = detectOrderBlocks([...bullishBreak, candle(5, 12, 13, 9, 10)], options);
    expect(result.orderBlocks[0].status).toBe("invalidated");
  });

  it("classifies a first bullish break as BOS and a bearish reversal as CHoCH", () => {
    const candles = [...bullishBreak, candle(5, 16, 17, 12, 15), candle(6, 14, 15, 10, 12), candle(7, 12, 14, 11, 13), candle(8, 11, 12, 8, 9)];
    const result = detectOrderBlocks(candles, options);
    expect(result.structureBreaks.map(item => item.classification)).toEqual(["BOS", "CHoCH"]);
    expect(result.structureBreaks[1].trendAfterBreak).toBe("bearish");
  });


  it("assigns a bounded detection-time strength score when volume is unavailable", () => {
    const block = detectOrderBlocks(bullishBreak, options).orderBlocks[0];
    expect(block.strengthScore).toBeGreaterThanOrEqual(0);
    expect(block.strengthScore).toBeLessThanOrEqual(100);
    expect(["weak", "moderate", "strong"]).toContain(block.strengthLabel);
  });

  it("scores stronger displacement at least as highly when volume is unavailable", () => {
    const stronger = [...bullishBreak.slice(0, 4), candle(4, 14, 19, 13, 18)];
    const baselineScore = detectOrderBlocks(bullishBreak, options).orderBlocks[0].strengthScore;
    const strongerScore = detectOrderBlocks(stronger, options).orderBlocks[0].strengthScore;
    expect(strongerScore).toBeGreaterThanOrEqual(baselineScore);
  });

  it("does not change the original score when later candles are appended", () => {
    const original = detectOrderBlocks(bullishBreak, options).orderBlocks[0].strengthScore;
    const later = detectOrderBlocks([...bullishBreak, candle(5, 16, 17, 12, 15)], options).orderBlocks[0].strengthScore;
    expect(later).toBe(original);
  });

  it("rejects candles that are not in chronological order", () => {
    expect(() => detectOrderBlocks([bullishBreak[1], bullishBreak[0]], options))
      .toThrow("Candles must be sorted");
  });

  it("returns no blocks when there is not enough structure to confirm a break", () => {
    expect(detectOrderBlocks(bullishBreak.slice(0, 3), options).orderBlocks).toHaveLength(0);
  });
});
