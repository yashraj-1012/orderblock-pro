import type { Candle } from "./order-block";

export type MarketDataRequest = {
  endpointTemplate: string;
  symbol: string;
  interval: string;
  from?: string;
  to?: string;
};
export type MarketDataResult = { symbol: string; candles: Candle[]; sourceUrl: string };

function timestamp(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value < 100_000_000_000 ? value * 1000 : value;
  if (typeof value === "string" && value.trim()) {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric < 100_000_000_000 ? numeric * 1000 : numeric;
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  throw new Error("Market-data response contains an invalid timestamp.");
}

/** Normalizes the provider-neutral JSON candle shape into the engine Candle contract. */
export function normalizeMarketCandles(payload: unknown): Candle[] {
  const rows = Array.isArray(payload) ? payload :
    payload && typeof payload === "object" && Array.isArray((payload as { candles?: unknown }).candles)
      ? (payload as { candles: unknown[] }).candles : null;
  if (!rows || rows.length < 8) throw new Error("Provider response must contain a candles array with at least 8 rows.");
  const candles = rows.map((item, index): Candle => {
    if (!item || typeof item !== "object") throw new Error(`Invalid candle at row ${index + 1}.`);
    const row = item as Record<string, unknown>;
    const number = (key: string) => {
      const value = Number(row[key]);
      if (row[key] === undefined || row[key] === null || row[key] === "" || !Number.isFinite(value)) {
        throw new Error(`Invalid ${key} value at candle row ${index + 1}.`);
      }
      return value;
    };
    const open=number("open"), high=number("high"), low=number("low"), close=number("close");
    const volume=row.volume === undefined || row.volume === null || row.volume === "" ? undefined : number("volume");
    if (high < Math.max(open,close,low) || low > Math.min(open,close,high) || (volume !== undefined && volume < 0)) {
      throw new Error(`Invalid OHLCV range at candle row ${index + 1}.`);
    }
    return { timestamp: timestamp(row.timestamp ?? row.date ?? row.time), open, high, low, close, ...(volume===undefined?{}:{volume}) };
  });
  for(let i=1;i<candles.length;i++) if(candles[i].timestamp<=candles[i-1].timestamp) throw new Error("Provider candles must be chronological with unique timestamps.");
  return candles;
}

export function buildMarketDataUrl(request: MarketDataRequest): string {
  if (!request.endpointTemplate.trim()) throw new Error("Enter a market-data endpoint URL template.");
  const values: Record<string,string> = {
    symbol: request.symbol.trim().toUpperCase(), interval: request.interval,
    from: request.from ?? "", to: request.to ?? "",
  };
  const expanded=request.endpointTemplate.replace(/\{(symbol|interval|from|to)\}/g,(_,key:string)=>encodeURIComponent(values[key]));
  let url: URL;
  try { url=new URL(expanded); } catch { throw new Error("Enter a valid absolute HTTPS endpoint URL."); }
  if(url.protocol!=="https:") throw new Error("Market-data endpoint must use HTTPS.");
  if(url.username || url.password) throw new Error("Do not put credentials in the endpoint URL.");
  return url.toString();
}

/**
 * Calls a public, CORS-enabled provider endpoint. No API keys or broker credentials
 * are accepted here; provider-specific authentication belongs in a trusted backend.
 */
export async function fetchPublicMarketCandles(request: MarketDataRequest): Promise<MarketDataResult> {
  const url=buildMarketDataUrl(request);
  const response=await fetch(url,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(15000)});
  if(!response.ok) throw new Error(`Market-data provider returned HTTP ${response.status}.`);
  const contentType=response.headers.get("content-type") ?? "";
  if(!contentType.includes("json")) throw new Error("Provider did not return JSON. Check its endpoint and response format.");
  const candles=normalizeMarketCandles(await response.json());
  return {symbol:request.symbol.trim().toUpperCase(),candles,sourceUrl:url};
}


export type BackendMarketDataResult = {
  symbol: string;
  candles: Candle[];
  metadata: { provider: string; retrievedAt: string; dataStatus: "historical-unverified" | "unverified"; interval?: string; requestedFrom?: string | null; requestedTo?: string | null; candleCount?: number; firstCandleAt?: number; lastCandleAt?: number; note: string };
};

/** Requests candles from the same-origin server API; provider credentials never enter browser code. */
export async function fetchBackendMarketCandles(request: {
  symbol: string; interval: string; from?: string; to?: string;
}): Promise<BackendMarketDataResult> {
  const params = new URLSearchParams({ symbol: request.symbol, interval: request.interval });
  if (request.from) params.set("from", request.from);
  if (request.to) params.set("to", request.to);
  const response = await fetch(`/api/market/candles?${params.toString()}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : `Market API returned HTTP ${response.status}.`);
  const candles = normalizeMarketCandles(payload);
  if (!payload.metadata || typeof payload.metadata !== "object") throw new Error("Market API response is missing source metadata.");
  return { symbol: request.symbol.trim().toUpperCase(), candles, metadata: payload.metadata as BackendMarketDataResult["metadata"] };
}

export type BackendLtpQuote = {
  symbol: string;
  instrumentKey: string;
  lastPrice: number;
  previousClose?: number;
  volume?: number;
  lastTradedQuantity?: number;
  retrievedAt: string;
  dataStatus: "provider-reported-ltp-unverified";
};

export async function fetchBackendMarketLtp(symbols: string[]): Promise<{
  quotes: BackendLtpQuote[];
  missingSymbols: string[];
  metadata: { provider: string; retrievedAt: string; dataStatus: "provider-reported-ltp-unverified"; note: string };
}> {
  const params = new URLSearchParams({ symbols: symbols.join(",") });
  const response = await fetch("/api/market/ltp?" + params.toString(), {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : "Market LTP API returned HTTP " + response.status + ".");
  if (!Array.isArray(payload.quotes) || !payload.metadata || typeof payload.metadata !== "object") {
    throw new Error("Market LTP API response is missing quote data or metadata.");
  }
  return {
    quotes: payload.quotes as BackendLtpQuote[],
    missingSymbols: Array.isArray(payload.missingSymbols) ? payload.missingSymbols as string[] : [],
    metadata: payload.metadata as { provider: string; retrievedAt: string; dataStatus: "provider-reported-ltp-unverified"; note: string },
  };
}
