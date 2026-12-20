import { createServer } from "node:http";
import { getMarketCandles, searchMarketInstruments, allowRequest } from "./market-api.mjs";

const server = createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "GET" && req.url === "/api/health") {
    res.writeHead(200);
    res.end(JSON.stringify({ ok: true, providerConfigured: String(process.env.MARKET_DATA_PROVIDER || "custom").toLowerCase() === "upstox" ? Boolean(process.env.UPSTOX_ANALYTICS_TOKEN || process.env.UPSTOX_ACCESS_TOKEN) : Boolean(process.env.MARKET_DATA_URL_TEMPLATE) }));
    return;
  }
  const url = new URL(req.url || "/", "http://localhost");
  if (req.method === "GET" && url.pathname === "/api/instruments/search") {\n    const clientKey = req.socket.remoteAddress || "unknown";\n    if (!allowRequest(clientKey)) { res.writeHead(429); res.end(JSON.stringify({ error: "Rate limit exceeded. Try again shortly." })); return; }\n    try {\n      const instruments = await searchMarketInstruments(url.searchParams.get("query") || "");\n      res.writeHead(200); res.end(JSON.stringify({ instruments, source: "Upstox NSE BOD instrument master", retrievedAt: new Date().toISOString() }));\n    } catch (error) {\n      const status = Number(error?.statusCode) || 400;\n      res.writeHead(status); res.end(JSON.stringify({ error: error instanceof Error ? error.message : "Instrument search failed." }));\n    }\n    return;\n  }\n  if (req.method !== "GET" || url.pathname !== "/api/market/candles") {
    res.writeHead(404); res.end(JSON.stringify({ error: "Not found." })); return;
  }
  const clientKey = req.socket.remoteAddress || "unknown";
  if (!allowRequest(clientKey)) {
    res.writeHead(429); res.end(JSON.stringify({ error: "Rate limit exceeded. Try again shortly." })); return;
  }
  try {
    const result = await getMarketCandles(Object.fromEntries(url.searchParams));
    res.writeHead(200); res.end(JSON.stringify(result));
  } catch (error) {
    const status = Number(error?.statusCode) || 400;
    res.writeHead(status);
    res.end(JSON.stringify({ error: error instanceof Error ? error.message : "Market-data request failed." }));
  }
});

const port = Number(process.env.API_PORT || 8787);
server.listen(port, "0.0.0.0", () => {
  console.log(`OrderBlock Pro API listening on port ${port}`);
});
