import { afterEach, describe, expect, it } from "vitest";
import { clearInstrumentCatalogCache, getNseInstrumentCatalog, resolveNseInstrumentKey, searchNseInstruments } from "./instruments.mjs";

const master = [
  { segment: "NSE_EQ", exchange: "NSE", instrument_type: "EQ", instrument_key: "NSE_EQ|INE002A01018", trading_symbol: "RELIANCE", name: "RELIANCE INDUSTRIES LTD" },
  { segment: "NSE_EQ", exchange: "NSE", instrument_type: "EQ", instrument_key: "NSE_EQ|INE467B01029", trading_symbol: "TCS", name: "TATA CONSULTANCY SERVICES LTD" },
  { segment: "NSE_INDEX", exchange: "NSE", instrument_type: "INDEX", instrument_key: "NSE_INDEX|Nifty 50", trading_symbol: "NIFTY", name: "Nifty 50" },
  { segment: "NSE_INDEX", exchange: "NSE", instrument_type: "INDEX", instrument_key: "NSE_INDEX|Nifty Bank", trading_symbol: "BANKNIFTY", name: "Nifty Bank" },
  { segment: "NSE_FO", exchange: "NSE", instrument_type: "FUT", instrument_key: "NSE_FO|123", trading_symbol: "TCS FUT", name: "TCS FUT" },
];

afterEach(() => clearInstrumentCatalogCache());

describe("Upstox NSE instrument master", () => {
  it("searches equity and index symbols but excludes derivatives", async () => {
    const results = await searchNseInstruments("NIFTY", async () => ({ ok: true, json: async () => master }));
    expect(results).toHaveLength(2);
    expect(results[0].instrumentKey).toBe("NSE_INDEX|Nifty 50");
    expect(results[1].tradingSymbol).toBe("BANKNIFTY");
  });
  it("matches company names and returns the stable instrument key", async () => {
    const result = await searchNseInstruments("TATA CONSULTANCY", async () => ({ ok: true, json: async () => master }));
    expect(result[0].tradingSymbol).toBe("TCS");
    expect(result[0].instrumentKey).toBe("NSE_EQ|INE467B01029");
  });
  it("resolves exact symbols automatically for market-data requests", async () => {
    const key = await resolveNseInstrumentKey("BANKNIFTY", async () => ({ ok: true, json: async () => master }));
    expect(key).toBe("NSE_INDEX|Nifty Bank");
  });
  it("rejects short queries and failed upstream responses", async () => {
    await expect(searchNseInstruments("T")).rejects.toThrow(/between 2 and 50/);
    await expect(getNseInstrumentCatalog(async () => ({ ok: false }))).rejects.toThrow(/download/);
  });

  it("includes NSE equity series beyond EQ and refuses ambiguous exact mappings", async () => {
    const alternate = [...master,
      { segment: "NSE_EQ", exchange: "NSE", instrument_type: "A", instrument_key: "NSE_EQ|ALTKEY", trading_symbol: "ALTTEST", name: "ALTERNATE TEST" },
      { segment: "NSE_EQ", exchange: "NSE", instrument_type: "BE", instrument_key: "NSE_EQ|ALTKEY2", trading_symbol: "ALTTEST", name: "ALTERNATE TEST SERIES" }
    ];
    const results = await searchNseInstruments("ALTTEST", async () => ({ ok: true, json: async () => alternate }));
    expect(results.some(item => item.instrumentType === "A")).toBe(true);
    await expect(resolveNseInstrumentKey("ALTTEST", async () => ({ ok: true, json: async () => alternate }))).rejects.toThrow(/More than one NSE equity/);
  });
  it("caches the downloaded master during the cache window", async () => {
    let calls = 0;
    const fetchMock = async () => { calls++; return { ok: true, json: async () => master }; };
    await getNseInstrumentCatalog(fetchMock);
    await getNseInstrumentCatalog(fetchMock);
    expect(calls).toBe(1);
  });
});
