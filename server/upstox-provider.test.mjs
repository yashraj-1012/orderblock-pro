import { describe, expect, it } from "vitest";
import { buildUpstoxRequest, normalizeUpstoxPayload, buildUpstoxLtpRequest, normalizeUpstoxLtpPayload } from "./upstox-provider.mjs";

describe("Upstox provider adapter", () => {
  const env = {
    UPSTOX_ACCESS_TOKEN: "test-daily-token",
    UPSTOX_INSTRUMENT_MAP: JSON.stringify({ TCS: "NSE_EQ|INE467B01029" })
  };
  it("builds a dated V3 historical request with server-side bearer auth", () => {
    const result = buildUpstoxRequest({ symbol: "TCS", interval: "15m", from: "2026-01-01", to: "2026-01-31" }, env);
    expect(result.url.pathname).toContain("/minutes/15/2026-01-31/2026-01-01");
    expect(result.headers.Authorization).toBe("Bearer test-daily-token");
  });
  it("prefers the read-only analytics token when both token variables exist", () => {
    const result = buildUpstoxRequest(
      { symbol: "TCS", interval: "1d", from: "2026-01-01", to: "2026-01-31" },
      { ...env, UPSTOX_ANALYTICS_TOKEN: "test-analytics-token" }
    );
    expect(result.headers.Authorization).toBe("Bearer test-analytics-token");
  });
  it("accepts an analytics token without a daily access token", () => {
    const result = buildUpstoxRequest(
      { symbol: "TCS", interval: "1d", from: "2026-01-01", to: "2026-01-31" },
      { UPSTOX_ANALYTICS_TOKEN: "test-analytics-token", UPSTOX_INSTRUMENT_MAP: env.UPSTOX_INSTRUMENT_MAP }
    );
    expect(result.headers.Authorization).toBe("Bearer test-analytics-token");
  });
  it("requires credentials, instrument mapping and dates", () => {
    expect(() => buildUpstoxRequest({ symbol: "TCS", interval: "1d", from: "2026-01-01", to: "2026-01-31" }, {})).toThrow(/instrument key/);
    expect(() => buildUpstoxRequest({ symbol: "TCS", interval: "1d" }, env)).toThrow(/dates/);
  });

  it("builds an authenticated LTP V3 request for multiple instrument keys", () => {
    const result=buildUpstoxLtpRequest(["NSE_EQ|INE002A01018","NSE_INDEX|Nifty 50"],{UPSTOX_ANALYTICS_TOKEN:"analytics"});
    expect(result.url.pathname).toBe("/v3/market-quote/ltp");
    expect(result.url.searchParams.get("instrument_key")).toBe("NSE_EQ|INE002A01018,NSE_INDEX|Nifty 50");
    expect(result.headers.Authorization).toBe("Bearer analytics");
  });
  it("normalizes provider LTP quotes without claiming verified real-time status", () => {
    const instruments=[{symbol:"RELIANCE",instrumentKey:"NSE_EQ|INE002A01018"}];
    const result=normalizeUpstoxLtpPayload({status:"success",data:{"NSE_EQ:RELIANCE":{
      instrument_token:"NSE_EQ|INE002A01018",last_price:1500,cp:1490,volume:12345,ltq:50
    }}},instruments,"2026-12-20T10:00:00.000Z");
    expect(result[0]).toMatchObject({symbol:"RELIANCE",lastPrice:1500,previousClose:1490,volume:12345,lastTradedQuantity:50,dataStatus:"provider-reported-ltp-unverified"});
  });
  it("rejects missing credentials and invalid LTP payloads", () => {
    expect(()=>buildUpstoxLtpRequest(["NSE_EQ|KEY"],{})).toThrow(/token is missing/);
    expect(()=>normalizeUpstoxLtpPayload({status:"error",data:{}},[])).toThrow(/unexpected LTP/);
  });
  it("normalizes Upstox tuple candles into validated OHLCV", () => {
    const rows = Array.from({ length: 8 }, (_, i) => [
      "2026-01-01T09:" + String(15 + i).padStart(2, "0") + ":00+05:30", 100, 103, 99, 102, 500
    ]);
    expect(normalizeUpstoxPayload({ status: "success", data: { candles: rows } })).toHaveLength(8);
  });
});
