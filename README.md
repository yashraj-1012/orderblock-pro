# OrderBlock Pro

A personal NSE market-analysis workspace. This project is independently implemented and uses original code and branding; it is not affiliated with OrderBlocks.in.

## Current milestone
- Responsive dashboard shell and navigation
- Browser-based historical OHLCV CSV import and validation
- Deterministic order-block detection with 11 unit tests
- Interactive candlestick chart with demand/supply zone overlays from imported data
- Search and bullish/bearish filters over clearly labelled illustrative sample rows
- NIFTY 50 and BANK NIFTY data placeholders
- Explicit warning that no live feed is connected

## Important data notice
No live market data is connected. Sample rows are placeholders and must not be used for trading decisions. The next milestone is to add a provider adapter for legally usable delayed or historical Indian market data.

## Development
- React + TypeScript + Vite
- Lightweight Charts dependency is included for the charting milestone
- `npm install` then `npm run dev`
- `npm run build` for a production build

## Roadmap
1. API and database schema
2. Historical candle ingestion with source attribution and timestamps
3. Deterministic order-block and market-structure calculations with tests
4. Candlestick chart overlays
5. Scanner refresh worker
6. Watchlists, alerts and private trading journal

Order-block zones are technical-analysis interpretations of OHLCV data, not proof of institutional orders or predictive signals. No broker execution or automated trading is included.

## Secure market-data backend

The Node API proxies provider candles so optional provider credentials remain server-side. Configure the variables in `.env.example` in a local `.env` file or hosting environment. Run `npm run dev:api` and `npm run dev` in separate terminals. The Vite development server proxies `/api` to port 8787.

See [secure market-data API documentation](docs/secure-market-data-api.md). Data status remains explicitly unverified until the provider's delay and licensing claims are checked. A static-only deployment does not run this Node API.
