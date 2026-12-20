import { describe, expect, it } from "vitest";
import { parseCandlesCsv } from "./csv-candles";

describe("parseCandlesCsv", () => {
  it("parses ISO dates and OHLCV values", () => {
    const result = parseCandlesCsv("date,open,high,low,close,volume\n2026-01-01,100,110,95,108,1200\n2026-01-02,108,112,105,111,1400");
    expect(result.candles).toHaveLength(2);
    expect(result.candles[0]).toMatchObject({ open: 100, high: 110, low: 95, close: 108, volume: 1200 });
    expect(result.candles[0].timestamp).toBe(Date.parse("2026-01-01"));
    expect(result.warnings).toHaveLength(0);
  });

  it("accepts Unix timestamps in seconds and converts them to milliseconds", () => {
    const result = parseCandlesCsv("timestamp,open,high,low,close\n1767225600,10,12,9,11");
    expect(result.candles[0].timestamp).toBe(1767225600000);
    expect(result.warnings).toContain("No volume column found; volume-based analysis will be unavailable.");
  });

  it("supports quoted CSV fields in headers and date values", () => {
    const result = parseCandlesCsv('"date","open","high","low","close"\n"2026-01-01",10,12,9,11');
    expect(result.candles).toHaveLength(1);
  });

  it("rejects malformed OHLC rows", () => {
    expect(() => parseCandlesCsv("date,open,high,low,close\n2026-01-01,10,9,8,11"))
      .toThrow("invalid OHLC range");
  });

  it("rejects duplicate or out-of-order timestamps", () => {
    expect(() => parseCandlesCsv("date,open,high,low,close\n2026-01-02,10,12,9,11\n2026-01-01,11,13,10,12"))
      .toThrow("strictly increasing");
  });

  it("rejects missing columns and non-numeric prices", () => {
    expect(() => parseCandlesCsv("date,open,close\n2026-01-01,10,11")).toThrow("missing required");
    expect(() => parseCandlesCsv("date,open,high,low,close\n2026-01-01,abc,12,9,11")).toThrow("invalid open");
  });
});
