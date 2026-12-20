import { describe, expect, it } from "vitest";
import { findMultiTimeframeConfluence } from "./multi-timeframe";
import type { OrderBlock } from "./order-block";

const block = (id: string, side: "demand" | "supply", low: number, high: number): OrderBlock => ({
  id, side, low, high, originIndex: 1, detectedAtIndex: 3,
  originTime: 1000, detectedAt: 2000, breakLevel: high,
  status: "fresh", statusAtIndex: 3, strengthScore: 60, strengthLabel: "moderate",
});

describe("findMultiTimeframeConfluence", () => {
  it("finds overlapping demand zones across different timeframes", () => {
    const result = findMultiTimeframeConfluence([
      { timeframe: "15m", blocks: [block("a", "demand", 100, 105)] },
      { timeframe: "1h", blocks: [block("b", "demand", 102, 107)] },
      { timeframe: "1d", blocks: [block("c", "demand", 103, 108)] },
    ]);
    expect(result[0]).toMatchObject({
      side: "demand", low: 103, high: 105,
      timeframes: ["15m", "1d", "1h"],
      confluenceScore: 100, label: "high-confluence",
    });
  });

  it("does not combine opposite-side or non-overlapping zones", () => {
    const result = findMultiTimeframeConfluence([
      { timeframe: "15m", blocks: [block("a", "demand", 100, 105)] },
      { timeframe: "1h", blocks: [block("b", "supply", 102, 107), block("c", "demand", 110, 115)] },
    ]);
    expect(result.every((zone) => zone.timeframes.length === 1)).toBe(true);
  });

  it("counts each timeframe only once in a confluence group", () => {
    const result = findMultiTimeframeConfluence([
      { timeframe: "15m", blocks: [block("a", "demand", 100, 105), block("b", "demand", 101, 106)] },
      { timeframe: "1h", blocks: [block("c", "demand", 102, 104)] },
    ]);
    expect(result.some((zone) => zone.timeframes.length === 2)).toBe(true);
    expect(result.every((zone) => new Set(zone.timeframes).size === zone.timeframes.length)).toBe(true);
  });

  it("returns no zones for an empty input", () => {
    expect(findMultiTimeframeConfluence([])).toEqual([]);
  });

  it("rejects blank or duplicate timeframe names", () => {
    expect(() => findMultiTimeframeConfluence([{ timeframe: " ", blocks: [] }])).toThrow("non-empty");
    expect(() => findMultiTimeframeConfluence([
      { timeframe: "1h", blocks: [] }, { timeframe: "1h", blocks: [] },
    ])).toThrow("unique");
  });
});
