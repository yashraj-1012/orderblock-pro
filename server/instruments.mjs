const NSE_MASTER_URL = "https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
let catalogCache = null;
let catalogLoadedAt = 0;
let catalogPromise = null;

function normalizeInstrument(row) {
  if (!row || typeof row !== "object" ||
      typeof row.instrument_key !== "string" ||
      typeof row.trading_symbol !== "string" ||
      typeof row.segment !== "string") return null;
  return {
    instrumentKey: row.instrument_key,
    tradingSymbol: row.trading_symbol,
    name: typeof row.name === "string" ? row.name : row.trading_symbol,
    segment: row.segment,
    instrumentType: typeof row.instrument_type === "string" ? row.instrument_type : "",
    exchange: typeof row.exchange === "string" ? row.exchange : "NSE",
    isin: typeof row.isin === "string" ? row.isin : undefined,
  };
}

export async function getNseInstrumentCatalog(fetchImpl = fetch) {
  if (catalogCache && Date.now() - catalogLoadedAt < CACHE_TTL_MS) return catalogCache;
  if (catalogPromise) return catalogPromise;
  catalogPromise = (async () => {
    const response = await fetchImpl(NSE_MASTER_URL, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      const error = new Error("Unable to download the Upstox NSE instrument master.");
      error.statusCode = 502;
      throw error;
    }
    const payload = await response.json();
    if (!Array.isArray(payload) || payload.length === 0) {
      throw new Error("Upstox NSE instrument master returned an invalid format.");
    }
    const catalog = payload.map(normalizeInstrument).filter(Boolean);
    if (!catalog.length) throw new Error("Upstox NSE instrument master contained no usable instruments.");
    catalogCache = catalog;
    catalogLoadedAt = Date.now();
    return catalog;
  })();
  try { return await catalogPromise; }
  finally { catalogPromise = null; }
}

export async function searchNseInstruments(query, fetchImpl = fetch) {
  const term = String(query ?? "").trim().toUpperCase();
  if (term.length < 2 || term.length > 50) {
    throw new Error("Instrument search must contain between 2 and 50 characters.");
  }
  const catalog = await getNseInstrumentCatalog(fetchImpl);
  const matches = catalog.filter(item =>
    (item.segment === "NSE_EQ" && Boolean(item.instrumentType)) ||
    (item.segment === "NSE_INDEX" && item.instrumentType === "INDEX")
  ).filter(item =>
    item.tradingSymbol.toUpperCase().includes(term) ||
    item.name.toUpperCase().includes(term)
  );
  matches.sort((a, b) => {
    const aExact = a.tradingSymbol.toUpperCase() === term ? 0 : 1;
    const bExact = b.tradingSymbol.toUpperCase() === term ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;
    if (a.segment !== b.segment) return a.segment === "NSE_EQ" ? -1 : 1;
    return a.tradingSymbol.localeCompare(b.tradingSymbol);
  });
  return matches.slice(0, 25);
}

export async function resolveNseInstrumentKey(symbol, fetchImpl = fetch) {
  const results = await searchNseInstruments(symbol, fetchImpl);
  const exact = results.filter(item => item.tradingSymbol.toUpperCase() === symbol.toUpperCase());
  const equities = exact.filter(item => item.segment === "NSE_EQ");
  const indices = exact.filter(item => item.segment === "NSE_INDEX");
  if (equities.length === 1) return equities[0].instrumentKey;
  if (equities.length > 1) throw new Error("More than one NSE equity instrument exactly matches " + symbol + ". Use Instrument lookup and select the intended listing.");
  if (indices.length === 1) return indices[0].instrumentKey;
  if (indices.length > 1) throw new Error("More than one NSE index instrument exactly matches " + symbol + ". Use Instrument lookup to select the intended index.");
  throw new Error("No exact NSE equity or index match found for " + symbol + ". Use Instrument lookup to confirm the listed symbol.");
}

export function clearInstrumentCatalogCache() {
  catalogCache = null;
  catalogLoadedAt = 0;
  catalogPromise = null;
}
