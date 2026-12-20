# OrderBlock Pro

A personal-use NSE market-analysis workspace for NIFTY, BANKNIFTY and NSE equities. The project uses original code, UI and branding; it is not affiliated with OrderBlocks.in.

## What is implemented

- Upstox Historical Candle V3 integration with server-side credentials.
- Automatic NSE equity/index instrument resolution from the Upstox instrument master, with optional explicit overrides.
- On-demand Upstox V3 LTP quotes for up to 25 symbols per request.
- Provider configuration health endpoint and historical candle freshness metadata.
- CSV import and validation for historical OHLCV candles.
- Deterministic order blocks, BOS/CHoCH, FVGs, liquidity pools and zone-strength scoring.
- Multi-timeframe price-zone confluence.
- Candlestick charts with selectable NSE-aligned intervals, multi-symbol dataset selection, lifecycle overlays and Asia/Kolkata formatting.
- Historical NSE structure map built from scanner results.
- Historical multi-symbol scanner.
- Browser-persistent watchlists, 1/2/5-minute in-tab LTP monitoring, opt-in browser notifications and latest-candle structure events (zone touch, BOS/CHoCH, liquidity sweep and FVG fill).
- Conservative order-block retest backtesting with risk sizing, fees and slippage.
- Browser-local trade journal with manual entries and backtest trade import.
- Validated JSON export/import for watchlists, alerts and journal backups.

## Market-data and trading limitations

Historical candles are labeled historical and unverified. LTP values are provider-reported, but exchange delay, entitlement and exact trade timestamp are not independently verified. LTP is fetched on demand; there is no WebSocket streaming or background monitoring yet.

Backtesting uses a simple order-block retest rule, enters on the next candle open, and assumes stop-loss first if a candle touches both stop and target. It is a research baseline, not evidence of predictive performance. Fees and slippage are configurable; taxes and all statutory charges are not modeled.

Watchlists and journal entries are stored in the current browser's local storage. They are not synchronized or backed up remotely. No broker order placement or automated execution is included.

## Local development

1. Install Node.js 22.12 or newer.
2. Copy .env.upstox.example to .env.
3. Add your Upstox Analytics Token to .env on the server only. Never commit .env or paste tokens into the browser.
4. Run npm install.
5. Start the API with npm run dev:api.
6. Start the frontend in another terminal with npm run dev.
7. Open the local Vite address and use Market Data to check server configuration, search symbols, fetch candles or request LTP quotes.

The API binds to 127.0.0.1 by default. Do not expose the unauthenticated API publicly. Any hosted deployment requires authentication, access controls, shared rate limiting and a security review first.

## Quality checks

- npm test
- npm run build
- npm audit

GitHub Actions runs the tests, production build and dependency audit summary.

## Phased roadmap

See docs/roadmap.md for the current status of all five delivery phases and remaining work. See docs/upstox-setup.md and docs/secure-market-data-api.md for provider configuration and limitations.

Order-block zones are technical-analysis interpretations of OHLCV data, not proof of institutional orders, participant intent or predictive signals.
