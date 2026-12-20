import { buildUpstoxRequest, normalizeUpstoxPayload } from "./upstox-provider.mjs";
import { resolveNseInstrumentKey, searchNseInstruments } from "./instruments.mjs";
const ALLOWED_INTERVALS = new Set(["1m","5m","15m","30m","1h","1d","1w"]);
const cache = new Map();
const requests = new Map();
const CACHE_TTL_MS = 15_000;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 30;

export function validateMarketRequest(params) {
  const symbol = String(params.symbol ?? "").trim().toUpperCase();
  const interval = String(params.interval ?? "").trim();
  const from = String(params.from ?? "").trim();
  const to = String(params.to ?? "").trim();
  if (!/^[A-Z0-9._-]{1,30}$/.test(symbol)) throw new Error("Invalid symbol.");
  if (!ALLOWED_INTERVALS.has(interval)) throw new Error("Unsupported candle interval.");
  for (const [label, value] of [["from", from], ["to", to]]) {
    if (value && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)))) throw new Error(`Invalid ${label} date.`);
  }
  if (from && to && from > to) throw new Error("From date must not be after to date.");
  return { symbol, interval, from, to };
}

function normalizeRows(payload) {
  const rows = Array.isArray(payload) ? payload : payload?.candles;
  if (!Array.isArray(rows) || rows.length < 8 || rows.length > 20_000) throw new Error("Provider must return between 8 and 20,000 candles.");
  let previous = -Infinity;
  return rows.map((row, index) => {
    const rawTime = row?.timestamp ?? row?.date ?? row?.time;
    const numericTime = typeof rawTime === "number" || (typeof rawTime === "string" && /^\d+(\.\d+)?$/.test(rawTime));
    const parsedTime = numericTime ? Number(rawTime) * (Number(rawTime) < 100_000_000_000 ? 1000 : 1) : Date.parse(rawTime);
    const candle = { timestamp: parsedTime, open: Number(row.open), high: Number(row.high), low: Number(row.low), close: Number(row.close) };
    if (row.volume !== undefined && row.volume !== null && row.volume !== "") candle.volume = Number(row.volume);
    if (!Number.isFinite(candle.timestamp) || candle.timestamp <= previous ||
      ![candle.open,candle.high,candle.low,candle.close].every(Number.isFinite) ||
      candle.high < Math.max(candle.open,candle.close,candle.low) ||
      candle.low > Math.min(candle.open,candle.close,candle.high) ||
      (candle.volume !== undefined && (!Number.isFinite(candle.volume) || candle.volume < 0))) {
      throw new Error(`Provider returned an invalid candle at row ${index + 1}.`);
    }
    previous = candle.timestamp;
    return candle;
  });
}

export async function searchMarketInstruments(query, fetchImpl = fetch) {
  return searchNseInstruments(query, fetchImpl);
}

export async function getMarketCandles(params, env = process.env, fetchImpl = fetch) {
  const request = validateMarketRequest(params);
  const provider = String(env.MARKET_DATA_PROVIDER || "custom").toLowerCase();
  if (provider !== "upstox" && !env.MARKET_DATA_URL_TEMPLATE) {
    const error = new Error("Server market-data provider is not configured. Select Upstox or set MARKET_DATA_URL_TEMPLATE.");
    error.statusCode = 503;
    throw error;
  }
  const key = JSON.stringify([provider, env.UPSTOX_INSTRUMENT_MAP || "", env.MARKET_DATA_URL_TEMPLATE || "", request]);
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return { ...cached.value, cache: "hit" };
  let url, headers;
  if (provider === "upstox") {
    let instrumentMap;
    try { instrumentMap = JSON.parse(env.UPSTOX_INSTRUMENT_MAP || "{}"); }
    catch { throw new Error("UPSTOX_INSTRUMENT_MAP must be valid JSON."); }
    if (!instrumentMap[request.symbol]) {
      instrumentMap[request.symbol] = await resolveNseInstrumentKey(request.symbol, fetchImpl);
    }
    ({ url, headers } = buildUpstoxRequest(request, { ...env, UPSTOX_INSTRUMENT_MAP: JSON.stringify(instrumentMap) }));
  } else {
    let endpoint = env.MARKET_DATA_URL_TEMPLATE;
    endpoint = endpoint.split("{symbol}").join(encodeURIComponent(request.symbol));
    endpoint = endpoint.split("{interval}").join(encodeURIComponent(request.interval));
    endpoint = endpoint.split("{from}").join(encodeURIComponent(request.from));
    endpoint = endpoint.split("{to}").join(encodeURIComponent(request.to));
    url = new URL(endpoint);
    if (url.protocol !== "https:" || url.username || url.password) throw new Error("Configured provider URL must use HTTPS and contain no embedded credentials.");
    headers = { Accept: "application/json" };
    if (env.MARKET_DATA_API_KEY) {
      const headerName = env.MARKET_DATA_AUTH_HEADER || "Authorization";
      headers[headerName] = env.MARKET_DATA_AUTH_PREFIX === "Bearer" ? "Bearer " + env.MARKET_DATA_API_KEY : env.MARKET_DATA_API_KEY;
    }
  }
  const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(12_000) });
  if (!response.ok) {
    const error = new Error(`Market-data provider returned HTTP ${response.status}.`);
    error.statusCode = 502;
    throw error;
  }
  const payload = await response.json();
  const candles = provider === "upstox" ? normalizeUpstoxPayload(payload) : normalizeRows(payload);
  const value = {
    symbol: request.symbol,
    candles,
    metadata: {
      provider: provider === "upstox" ? "Upstox" : (env.MARKET_DATA_PROVIDER_NAME || "Configured provider"),
      retrievedAt: new Date().toISOString(),
      dataStatus: "unverified",
      note: "Provider delay, exchange licensing and real-time status have not been independently verified."
    }
  };
  cache.set(key, { at: Date.now(), value });
  return { ...value, cache: "miss" };
}

export function allowRequest(clientKey, now = Date.now()) {
  const current = (requests.get(clientKey) || []).filter(time => now - time < RATE_WINDOW_MS);
  if (current.length >= RATE_LIMIT) return false;
  current.push(now);
  requests.set(clientKey, current);
  return true;
}
