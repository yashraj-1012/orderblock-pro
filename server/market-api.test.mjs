import { afterEach, describe, expect, it } from "vitest";
import { allowRequest, getMarketCandles, validateMarketRequest } from "./market-api.mjs";

const candles = Array.from({ length: 8 }, (_, i) => ({
  timestamp: 1_700_000_000 + i * 60, open: 10, high: 12, low: 9, close: 11, volume: 100
}));

describe("secure market API", () => {
  it("validates symbols, intervals and date ranges", () => {
    expect(validateMarketRequest({ symbol: "tcs", interval: "1d" }).symbol).toBe("TCS");
    expect(() => validateMarketRequest({ symbol: "TCS", interval: "tick" })).toThrow(/interval/);
    expect(() => validateMarketRequest({ symbol: "TCS!", interval: "1d" })).toThrow(/symbol/);
    expect(() => validateMarketRequest({ symbol: "TCS", interval: "1d", from: "2026-12-20", to: "2026-01-01" })).toThrow(/after/);
  });
  it("does not expose provider credentials in the browser and returns normalized candles", async () => {
    let seenHeaders;
    const fetchMock = async (_url, options) => {
      seenHeaders = options.headers;
      return { ok: true, json: async () => ({ candles }) };
    };
    const result = await getMarketCandles({ symbol: "TCS", interval: "1d" }, {
      MARKET_DATA_URL_TEMPLATE: "https://provider.example/candles?symbol={symbol}&interval={interval}",
      MARKET_DATA_API_KEY: "server-secret", MARKET_DATA_AUTH_HEADER: "X-Api-Key",
      MARKET_DATA_PROVIDER_NAME: "Test provider"
    }, fetchMock);
    expect(seenHeaders["X-Api-Key"]).toBe("server-secret");
    expect(result.candles).toHaveLength(8);
    expect(result.metadata.dataStatus).toBe("unverified");
  });
  it("rejects missing provider configuration and malformed provider candles", async () => {
    await expect(getMarketCandles({ symbol: "TCS", interval: "1d" }, {})).rejects.toThrow(/not configured/);
    await expect(getMarketCandles({ symbol: "TCS", interval: "1d" }, {
      MARKET_DATA_URL_TEMPLATE: "https://provider.example"
    }, async () => ({ ok: true, json: async () => ({ candles: candles.slice(0, 4) }) }))).rejects.toThrow(/between 8/);
  });
  it("enforces a per-client request limit", () => {
    const key = "test-client-" + Math.random();
    for (let i = 0; i < 30; i++) expect(allowRequest(key, 1000 + i)).toBe(true);
    expect(allowRequest(key, 1031)).toBe(false);
    expect(allowRequest(key, 62_000)).toBe(true);
  });
});
