const INTERVALS = {
  "1m": ["minutes", "1"], "5m": ["minutes", "5"], "15m": ["minutes", "15"],
  "30m": ["minutes", "30"], "1h": ["hours", "1"], "1d": ["days", "1"], "1w": ["weeks", "1"]
};

export function buildUpstoxRequest(request, env = process.env) {
  let instruments;
  try { instruments = JSON.parse(env.UPSTOX_INSTRUMENT_MAP || "{}"); }
  catch { throw new Error("UPSTOX_INSTRUMENT_MAP must be valid JSON."); }
  const instrumentKey = instruments[request.symbol];
  if (typeof instrumentKey !== "string" || !instrumentKey.trim()) {
    throw new Error("No Upstox instrument key configured for " + request.symbol + ".");
  }
  // Analytics tokens are read-only and long-lived; prefer them for this analysis-only app.
  const token = env.UPSTOX_ANALYTICS_TOKEN || env.UPSTOX_ACCESS_TOKEN;
  if (!token) {
    const error = new Error("Upstox token is missing. Set UPSTOX_ANALYTICS_TOKEN on the server (recommended), or UPSTOX_ACCESS_TOKEN.");
    error.statusCode = 503;
    throw error;
  }
  if (!request.from || !request.to) throw new Error("Upstox historical candles require both From and To dates.");
  const interval = INTERVALS[request.interval];
  if (!interval) throw new Error("Unsupported Upstox candle interval.");
  const url = new URL(
    "https://api.upstox.com/v3/historical-candle/" +
    encodeURIComponent(instrumentKey) + "/" + interval[0] + "/" + interval[1] +
    "/" + request.to + "/" + request.from
  );
  return {
    url,
    headers: { Accept: "application/json", Authorization: "Bearer " + token }
  };
}

export function normalizeUpstoxPayload(payload) {
  if (payload?.status !== "success" || !Array.isArray(payload?.data?.candles)) {
    throw new Error("Upstox returned an unexpected response. Check the instrument key, token and date range.");
  }
  const rows = [...payload.data.candles].sort((left, right) => Date.parse(left?.[0]) - Date.parse(right?.[0]));
  if (rows.length < 8 || rows.length > 20000) throw new Error("Upstox must return between 8 and 20,000 candles.");
  let previous = -Infinity;
  return rows.map((row, index) => {
    if (!Array.isArray(row) || row.length < 5) throw new Error("Invalid Upstox candle at row " + (index + 1) + ".");
    const timestamp = Date.parse(row[0]);
    const candle = {
      timestamp, open: Number(row[1]), high: Number(row[2]),
      low: Number(row[3]), close: Number(row[4])
    };
    if (row[5] !== undefined && row[5] !== null) candle.volume = Number(row[5]);
    if (!Number.isFinite(timestamp) || timestamp <= previous ||
      ![candle.open, candle.high, candle.low, candle.close].every(Number.isFinite) ||
      candle.high < Math.max(candle.open, candle.close, candle.low) ||
      candle.low > Math.min(candle.open, candle.close, candle.high) ||
      (candle.volume !== undefined && (!Number.isFinite(candle.volume) || candle.volume < 0))) {
      throw new Error("Invalid Upstox candle values at row " + (index + 1) + ".");
    }
    previous = timestamp;
    return candle;
  });
}


export function buildUpstoxLtpRequest(instrumentKeys, env = process.env) {
  if (!Array.isArray(instrumentKeys) || instrumentKeys.length < 1 || instrumentKeys.length > 500 ||
      instrumentKeys.some(key => typeof key !== "string" || !key.trim())) {
    throw new Error("Upstox LTP requests require between 1 and 500 instrument keys.");
  }
  const token = env.UPSTOX_ANALYTICS_TOKEN || env.UPSTOX_ACCESS_TOKEN;
  if (!token) {
    const error = new Error("Upstox token is missing. Set UPSTOX_ANALYTICS_TOKEN on the server (recommended), or UPSTOX_ACCESS_TOKEN.");
    error.statusCode = 503;
    throw error;
  }
  const url = new URL("https://api.upstox.com/v3/market-quote/ltp");
  url.searchParams.set("instrument_key", instrumentKeys.join(","));
  return { url, headers: { Accept: "application/json", Authorization: "Bearer " + token } };
}

export function normalizeUpstoxLtpPayload(payload, instruments, retrievedAt = new Date().toISOString()) {
  if (payload?.status !== "success" || !payload?.data || typeof payload.data !== "object" || Array.isArray(payload.data)) {
    throw new Error("Upstox returned an unexpected LTP response. Check the token and instrument keys.");
  }
  const byKey = new Map(instruments.map(item => [item.instrumentKey, item]));
  const quotes = Object.values(payload.data).flatMap(item => {
    if (!item || typeof item !== "object") return [];
    const instrument = byKey.get(item.instrument_token);
    const lastPrice = Number(item.last_price);
    if (!instrument || !Number.isFinite(lastPrice) || lastPrice <= 0) return [];
    const previousClose = item.cp === undefined || item.cp === null ? undefined : Number(item.cp);
    const volume = item.volume === undefined || item.volume === null ? undefined : Number(item.volume);
    const lastTradedQuantity = item.ltq === undefined || item.ltq === null ? undefined : Number(item.ltq);
    return [{
      symbol: instrument.symbol,
      instrumentKey: instrument.instrumentKey,
      lastPrice,
      ...(Number.isFinite(previousClose) ? { previousClose } : {}),
      ...(Number.isFinite(volume) ? { volume } : {}),
      ...(Number.isFinite(lastTradedQuantity) ? { lastTradedQuantity } : {}),
      retrievedAt,
      dataStatus: "provider-reported-ltp-unverified",
    }];
  });
  if (!quotes.length) throw new Error("Upstox returned no usable LTP quotes for the requested NSE instruments.");
  return quotes;
}
