# Secure market-data API

The Node API keeps provider configuration and optional API credentials on the server. The browser calls the same-origin `/api/market/candles` endpoint; it never receives `MARKET_DATA_API_KEY`.

## Local development

1. Copy `.env.example` to `.env` and fill in the provider's HTTPS URL template and credentials, if required.
2. Run `npm run dev:api` in one terminal.
3. Run `npm run dev` in another terminal. Vite proxies `/api` to port 8787.
4. Check `http://localhost:5173/api/health`.

Do not commit `.env`. Add the same variables to the hosting provider's server-side environment settings for deployment. The API is a Node server, so static-only hosting does not run it; deployment needs a Node service or a serverless adapter.

## Endpoint

`GET /api/market/candles?symbol=TCS&interval=1d&from=2026-01-01&to=2026-12-20`

Allowed intervals: 1m, 5m, 15m, 30m, 1h, 1d, 1w. Symbols are restricted to letters, numbers, dot, underscore and hyphen. The upstream response must contain 8–20,000 chronological OHLC candles with timestamp/date/time, open, high, low, close and optional volume.

The API has a 12-second upstream timeout, 15-second in-memory response cache, and a basic per-IP in-memory limit of 30 requests/minute. These controls are suitable only as an MVP safeguard: deploy behind a trusted proxy, configure proxy-aware client IP handling, and use shared cache/rate-limit storage for multi-instance production. No authentication is enabled on the local API route, so do not expose it publicly without adding user authentication and stronger abuse protection.

## Data integrity and compliance

Every response labels data status as `unverified`. This is intentional: the API does not infer real-time/delayed status from a provider's name. Verify provider documentation, exchange entitlements, redistribution rights, symbol mapping, timezone and adjustment policy before relying on the feed. Never describe the feed as live unless the provider explicitly supplies trustworthy status metadata and the UI displays it accurately.


## Upstox provider

Set `MARKET_DATA_PROVIDER=upstox`, `UPSTOX_ACCESS_TOKEN`, and `UPSTOX_INSTRUMENT_MAP` as described in [Upstox setup](upstox-setup.md). The built-in adapter uses Upstox Historical Candle V3 and requires both `from` and `to` dates plus an exact instrument key for each symbol. It does not yet implement OAuth login or automatic access-token refresh. Keep the project for personal use under Upstox's API usage policy.
