import { buildUpstoxRequest, normalizeUpstoxPayload, buildUpstoxLtpRequest, normalizeUpstoxLtpPayload } from "./upstox-provider.mjs";
import { resolveNseInstrumentKey, searchNseInstruments } from "./instruments.mjs";

const ALLOWED_INTERVALS = new Set(["1m","5m","15m","30m","1h","1d","1w"]);
const cache = new Map();
const requests = new Map();
const CACHE_TTL_MS = 15_000;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 30;
const MAX_CACHE_ENTRIES = 500;
const MAX_RATE_LIMIT_CLIENTS = 10_000;
let lastRateCleanup = 0;

function parseIsoDate(value, label) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Invalid " + label + " date.");
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new Error("Invalid " + label + " date.");
  }
  return date;
}

function subtractCalendarMonths(date, months) {
  const targetMonthIndex = date.getUTCFullYear() * 12 + date.getUTCMonth() - months;
  const year = Math.floor(targetMonthIndex / 12);
  const month = ((targetMonthIndex % 12) + 12) % 12;
  const day = Math.min(date.getUTCDate(), new Date(Date.UTC(year, month + 1, 0)).getUTCDate());
  return new Date(Date.UTC(year, month, day));
}

function validateUpstoxRange(request) {
  if (!request.from || !request.to) throw new Error("Upstox historical candles require both From and To dates.");
  const from = parseIsoDate(request.from, "From");
  const to = parseIsoDate(request.to, "To");
  const months = ["1m", "5m", "15m"].includes(request.interval) ? 1 :
    ["30m", "1h"].includes(request.interval) ? 3 : null;
  if (months && from < subtractCalendarMonths(to, months)) {
    throw new Error("Upstox " + request.interval + " candles allow a maximum " +
      (months === 1 ? "one-month" : "three-month") +
      " historical range per request. Narrow the dates or split the request.");
  }
  if (request.interval === "1d") {
    const oldest = new Date(Date.UTC(to.getUTCFullYear() - 10, to.getUTCMonth(), to.getUTCDate()));
    if (from < oldest) throw new Error("Upstox daily candles are available for a maximum ten-year historical range per request.");
  }
}

export function getMarketDataHealth(env = process.env) {
  const provider = String(env.MARKET_DATA_PROVIDER || "custom").toLowerCase();
  const isUpstox = provider === "upstox";
  const credential = isUpstox
    ? (env.UPSTOX_ANALYTICS_TOKEN ? "analytics-token" : env.UPSTOX_ACCESS_TOKEN ? "daily-access-token" : "missing")
    : (env.MARKET_DATA_API_KEY ? "server-api-key" : "none");
  return {
    ok: true,
    provider: isUpstox ? "Upstox" : (env.MARKET_DATA_PROVIDER_NAME || "Custom provider"),
    providerMode: provider,
    configured: isUpstox ? credential !== "missing" : Boolean(env.MARKET_DATA_URL_TEMPLATE),
    credentialType: credential,
    instrumentResolution: isUpstox ? "automatic-nse-master-with-optional-overrides" : "provider-defined",
    upstreamConnectivity: "not-checked",
    note: "Configuration only; this endpoint does not test credentials or verify market-data freshness."
  };
}

export function validateMarketRequest(params) {
  const symbol = String(params.symbol ?? "").trim().toUpperCase();
  const interval = String(params.interval ?? "").trim();
  const from = String(params.from ?? "").trim();
  const to = String(params.to ?? "").trim();
  if (!/^[A-Z0-9._-]{1,30}$/.test(symbol)) throw new Error("Invalid symbol.");
  if (!ALLOWED_INTERVALS.has(interval)) throw new Error("Unsupported candle interval.");
  if (from) parseIsoDate(from, "From");
  if (to) parseIsoDate(to, "To");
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
      throw new Error("Provider returned an invalid candle at row " + (index + 1) + ".");
    }
    previous = candle.timestamp;
    return candle;
  });
}

export async function searchMarketInstruments(query, fetchImpl = fetch) {
  return searchNseInstruments(query, fetchImpl);
}

export async function getMarketLtp(params, env = process.env, fetchImpl = fetch) {
  const provider = String(env.MARKET_DATA_PROVIDER || "custom").toLowerCase();
  if (provider !== "upstox") {
    const error = new Error("Live LTP quotes are currently supported through the Upstox provider.");
    error.statusCode = 503;
    throw error;
  }
  const rawSymbols = Array.isArray(params.symbols) ? params.symbols : String(params.symbols ?? "").split(",");
  const symbols = rawSymbols.map(value => String(value).trim().toUpperCase()).filter(Boolean);
  if (symbols.length < 1 || symbols.length > 25) throw new Error("Enter between 1 and 25 NSE symbols for LTP quotes.");
  if (symbols.some(symbol => !/^[A-Z0-9._-]{1,30}$/.test(symbol))) throw new Error("One or more NSE symbols are invalid.");
  if (new Set(symbols).size !== symbols.length) throw new Error("Duplicate symbols are not allowed in an LTP request.");
  const instruments = await Promise.all(symbols.map(async symbol => ({
    symbol,
    instrumentKey: await resolveNseInstrumentKey(symbol, fetchImpl),
  })));
  const { url, headers } = buildUpstoxLtpRequest(instruments.map(item => item.instrumentKey), env);
  const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(12_000) });
  if (!response.ok) {
    const error = new Error("Upstox LTP API returned HTTP " + response.status + ".");
    error.statusCode = response.status === 429 ? 429 : 502;
    throw error;
  }
  const payload = await response.json();
  const retrievedAt = new Date().toISOString();
  const quotes = normalizeUpstoxLtpPayload(payload, instruments, retrievedAt);
  const returnedSymbols = new Set(quotes.map(item => item.symbol));
  return {
    quotes,
    missingSymbols: symbols.filter(symbol => !returnedSymbols.has(symbol)),
    metadata: {
      provider: "Upstox",
      retrievedAt,
      dataStatus: "provider-reported-ltp-unverified",
      note: "Last-traded prices returned by Upstox. Exchange delay and account entitlements are not independently verified; this is not a streaming feed."
    }
  };
}

export async function getMarketCandles(params, env = process.env, fetchImpl = fetch) {
  const request = validateMarketRequest(params);
  const provider = String(env.MARKET_DATA_PROVIDER || "custom").toLowerCase();
  if (provider !== "upstox" && !env.MARKET_DATA_URL_TEMPLATE) {
    const error = new Error("Server market-data provider is not configured. Select Upstox or set MARKET_DATA_URL_TEMPLATE.");
    error.statusCode = 503;
    throw error;
  }
  if (provider === "upstox") validateUpstoxRange(request);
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
    const error = new Error((provider === "upstox" ? "Upstox" : "Market-data provider") + " returned HTTP " + response.status + ".");
    error.statusCode = response.status === 429 ? 429 : 502;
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
      dataStatus: "historical-unverified",
      interval: request.interval,
      requestedFrom: request.from || null,
      requestedTo: request.to || null,
      candleCount: candles.length,
      firstCandleAt: candles[0].timestamp,
      lastCandleAt: candles[candles.length - 1].timestamp,
      note: "Historical candles returned by the provider. This does not represent a live quote or independently verify exchange delay/licensing."
    }
  };
  if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), value });
  return { ...value, cache: "miss" };
}

export function allowRequest(clientKey, now = Date.now()) {
  if (now - lastRateCleanup > RATE_WINDOW_MS) {
    for (const [key, times] of requests) {
      const active = times.filter(time => now - time < RATE_WINDOW_MS);
      if (active.length) requests.set(key, active);
      else requests.delete(key);
    }
    lastRateCleanup = now;
  }
  if (!requests.has(clientKey) && requests.size >= MAX_RATE_LIMIT_CLIENTS) return false;
  const current = (requests.get(clientKey) || []).filter(time => now - time < RATE_WINDOW_MS);
  if (current.length >= RATE_LIMIT) return false;
  current.push(now);
  requests.set(clientKey, current);
  return true;
}
