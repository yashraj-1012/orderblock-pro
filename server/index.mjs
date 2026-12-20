import { createServer } from "node:http";
import { getMarketCandles, getMarketLtp, searchMarketInstruments, getMarketDataHealth, allowRequest } from "./market-api.mjs";

const server = createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  const url = new URL(req.url || "/", "http://localhost");

  if (req.method === "GET" && url.pathname === "/api/health") {
    const health = getMarketDataHealth();
    res.writeHead(health.configured ? 200 : 503);
    res.end(JSON.stringify(health));
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/instruments/search") {
    const clientKey = req.socket.remoteAddress || "unknown";
    if (!allowRequest(clientKey)) {
      res.writeHead(429);
      res.end(JSON.stringify({ error: "Rate limit exceeded. Try again shortly." }));
      return;
    }
    try {
      const instruments = await searchMarketInstruments(url.searchParams.get("query") || "");
      res.writeHead(200);
      res.end(JSON.stringify({ instruments, source: "Upstox NSE BOD instrument master", retrievedAt: new Date().toISOString() }));
    } catch (error) {
      const status = Number(error?.statusCode) || 400;
      res.writeHead(status);
      res.end(JSON.stringify({ error: error instanceof Error ? error.message : "Instrument search failed." }));
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/market/ltp") {
    const clientKey = req.socket.remoteAddress || "unknown";
    if (!allowRequest(clientKey)) {
      res.writeHead(429);
      res.end(JSON.stringify({ error: "Rate limit exceeded. Try again shortly." }));
      return;
    }
    try {
      const result = await getMarketLtp({ symbols: url.searchParams.get("symbols") || "" });
      res.writeHead(200);
      res.end(JSON.stringify(result));
    } catch (error) {
      const status = Number(error?.statusCode) || 400;
      res.writeHead(status);
      res.end(JSON.stringify({ error: error instanceof Error ? error.message : "LTP quote request failed." }));
    }
    return;
  }

  if (req.method !== "GET" || url.pathname !== "/api/market/candles") {
    res.writeHead(404);
    res.end(JSON.stringify({ error: "Not found." }));
    return;
  }

  const clientKey = req.socket.remoteAddress || "unknown";
  if (!allowRequest(clientKey)) {
    res.writeHead(429);
    res.end(JSON.stringify({ error: "Rate limit exceeded. Try again shortly." }));
    return;
  }
  try {
    const result = await getMarketCandles(Object.fromEntries(url.searchParams));
    res.writeHead(200);
    res.end(JSON.stringify(result));
  } catch (error) {
    const status = Number(error?.statusCode) || 400;
    res.writeHead(status);
    res.end(JSON.stringify({ error: error instanceof Error ? error.message : "Market-data request failed." }));
  }
});

const port = Number(process.env.API_PORT || 8787);
const host = process.env.API_HOST || "127.0.0.1";
server.listen(port, host, () => {
  console.log("OrderBlock Pro API listening on " + host + ":" + port);
});
