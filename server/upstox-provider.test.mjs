import { describe, expect, it } from "vitest";
import { buildUpstoxRequest, normalizeUpstoxPayload } from "./upstox-provider.mjs";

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
  it("normalizes Upstox tuple candles into validated OHLCV", () => {
    const rows = Array.from({ length: 8 }, (_, i) => [
      "2026-01-01T09:" + String(15 + i).padStart(2, "0") + ":00+05:30", 100, 103, 99, 102, 500
    ]);
    expect(normalizeUpstoxPayload({ status: "success", data: { candles: rows } })).toHaveLength(8);
  });
});
