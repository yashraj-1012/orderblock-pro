import { afterEach, describe, expect, it } from "vitest";
import { allowRequest, getMarketCandles, getMarketDataHealth, validateMarketRequest } from "./market-api.mjs";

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
    expect(result.metadata.dataStatus).toBe("historical-unverified");
  });
  it("rejects missing provider configuration and malformed provider candles", async () => {
    await expect(getMarketCandles({ symbol: "TCS", interval: "1d" }, {})).rejects.toThrow(/not configured/);
    await expect(getMarketCandles({ symbol: "TCS", interval: "1d" }, {
      MARKET_DATA_URL_TEMPLATE: "https://provider.example"
    }, async () => ({ ok: true, json: async () => ({ candles: candles.slice(0, 4) }) }))).rejects.toThrow(/between 8/);
  });

  it("auto-resolves an NSE instrument key when no explicit map entry exists", async () => {
    const master = [{ segment: "NSE_EQ", exchange: "NSE", instrument_type: "EQ",
      instrument_key: "NSE_EQ|INE000A01000", trading_symbol: "AUTOTEST", name: "AUTO TEST LTD" }];
    const rows = Array.from({ length: 8 }, (_, i) => [
      "2026-01-01T09:" + String(15 + i).padStart(2, "0") + ":00+05:30", 100, 103, 99, 102, 500
    ]);
    let calls = 0;
    let historicalUrl;
    const fetchMock = async (url) => {
      calls++;
      if (calls === 1) return { ok: true, json: async () => master };
      historicalUrl = String(url);
      return { ok: true, json: async () => ({ status: "success", data: { candles: rows } }) };
    };
    const result = await getMarketCandles({ symbol: "AUTOTEST", interval: "1d", from: "2026-01-01", to: "2026-01-31" }, {
      MARKET_DATA_PROVIDER: "upstox", UPSTOX_ANALYTICS_TOKEN: "test-token"
    }, fetchMock);
    expect(historicalUrl).toContain("NSE_EQ%7CINE000A01000");
    expect(result.candles).toHaveLength(8);
  });

  it("rejects impossible calendar dates instead of accepting Date.parse rollover", () => {
    expect(() => validateMarketRequest({ symbol: "TCS", interval: "1d", from: "2026-02-30" })).toThrow(/Invalid From date/);
  });
  it("enforces Upstox historical range limits before making network requests", async () => {
    let calls = 0;
    const fetchMock = async () => { calls++; throw new Error("must not call provider"); };
    await expect(getMarketCandles({ symbol: "TCS", interval: "1m", from: "2026-01-01", to: "2026-03-01" }, {
      MARKET_DATA_PROVIDER: "upstox", UPSTOX_ANALYTICS_TOKEN: "test"
    }, fetchMock)).rejects.toThrow(/one-month/);
    await expect(getMarketCandles({ symbol: "TCS", interval: "30m", from: "2026-01-01", to: "2026-06-01" }, {
      MARKET_DATA_PROVIDER: "upstox", UPSTOX_ANALYTICS_TOKEN: "test"
    }, fetchMock)).rejects.toThrow(/three-month/);
    expect(calls).toBe(0);
  });
  it("returns explicit provider health without exposing credentials", () => {
    const health = getMarketDataHealth({ MARKET_DATA_PROVIDER: "upstox", UPSTOX_ANALYTICS_TOKEN: "do-not-return-this" });
    expect(health.configured).toBe(true);
    expect(health.credentialType).toBe("analytics-token");
    expect(JSON.stringify(health)).not.toContain("do-not-return-this");
    expect(health.upstreamConnectivity).toBe("not-checked");
  });
  it("includes candle range and freshness timestamps in historical metadata", async () => {
    const symbol = "METATEST";
    const result = await getMarketCandles({ symbol, interval: "1d" }, {
      MARKET_DATA_URL_TEMPLATE: "https://provider.example/" + symbol
    }, async () => ({ ok: true, json: async () => ({ candles }) }));
    expect(result.metadata.dataStatus).toBe("historical-unverified");
    expect(result.metadata.candleCount).toBe(8);
    expect(result.metadata.firstCandleAt).toBe(candles[0].timestamp * 1000);
    expect(result.metadata.lastCandleAt).toBe(candles[7].timestamp * 1000);
  });

  it("enforces a per-client request limit", () => {
    const key = "test-client-" + Math.random();
    for (let i = 0; i < 30; i++) expect(allowRequest(key, 1000 + i)).toBe(true);
    expect(allowRequest(key, 1031)).toBe(false);
    expect(allowRequest(key, 62_000)).toBe(true);
  });
});
