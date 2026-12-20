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


  it("produces the same confluence when timeframe uploads are reordered", () => {
    const inputs=[
      { timeframe: "15m", blocks: [block("a", "demand", 100, 110)] },
      { timeframe: "1h", blocks: [block("b-narrow", "demand", 104, 105), block("b-wide", "demand", 102, 108)] },
      { timeframe: "1d", blocks: [block("c", "demand", 103, 107)] },
    ];
    expect(findMultiTimeframeConfluence(inputs)).toEqual(findMultiTimeframeConfluence([...inputs].reverse()));
    expect(findMultiTimeframeConfluence(inputs).some(zone => zone.blockIds.includes("b-wide"))).toBe(true);
  });


  it("finds a three-timeframe match when the widest local overlap would block it", () => {
    const result=findMultiTimeframeConfluence([
      {timeframe:"15m",blocks:[block("seed","demand",0,10)]},
      {timeframe:"1h",blocks:[
        block("wide-but-incompatible","demand",0,5),
        block("narrow-compatible","demand",6,10),
      ]},
      {timeframe:"1d",blocks:[block("daily","demand",7,9)]},
    ]);
    expect(result[0]).toMatchObject({
      low:7,high:9,timeframes:["15m","1d","1h"],blockIds:["daily","narrow-compatible","seed"],
      confluenceScore:100,label:"high-confluence",
    });
  });
  it("excludes invalidated blocks from confluence calculations", () => {
    const invalidated={...block("old", "demand", 100, 105),status:"invalidated" as const};
    const result=findMultiTimeframeConfluence([
      {timeframe:"15m",blocks:[invalidated]},
      {timeframe:"1h",blocks:[block("active","demand",102,107)]},
    ]);
    expect(result.every(zone=>!zone.blockIds.includes("old"))).toBe(true);
  });

  it("rejects malformed price ranges", () => {
    const malformed={...block("bad","demand",100,105),high:Number.NaN};
    expect(()=>findMultiTimeframeConfluence([{timeframe:"15m",blocks:[malformed]}])).toThrow(/finite/);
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
