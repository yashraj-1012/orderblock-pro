# OrderBlock Pro — phased delivery roadmap

This roadmap targets a personal-use NSE market-analysis platform. It excludes broker order placement and automated execution. Market data must be sourced from a permitted provider; sample values must never be presented as live.

## Phase 1 — Market-data foundation (in progress)
- [x] Server-side Upstox historical candle adapter
- [x] Read-only Analytics Token support
- [x] NSE instrument-master search and automatic exact-symbol resolution
- [x] Provider configuration health endpoint (does not claim upstream connectivity)
- [x] Historical date-range validation, candle freshness metadata, and server-side cache bounds
- [ ] Verify end-to-end historical candle retrieval with the owner's configured token
- [x] Add on-demand Upstox V3 LTP quote retrieval for up to 25 NSE symbols
- [ ] Add WebSocket streaming after validating account permissions and data terms

**Exit criteria:** a user can select supported NSE symbols, retrieve real provider candles, and see clear source, timestamp, and data-status metadata. The final verification still requires a privately configured Upstox token.

## Phase 2 — Analysis engine and chart workspace (in progress)
- [x] Order blocks, BOS/CHoCH, FVG, liquidity pools
- [x] Zone strength and multi-timeframe confluence baseline
- [x] Chronological liquidity-pool lifecycle; later swings cannot reprice earlier sweep history
- [x] Deterministic multi-timeframe matching that excludes invalidated zones
- [x] Chart IST timestamps, visible-range-aware overlays, and zone lifecycle styling
- [ ] Improve multi-timeframe clustering beyond the current deterministic greedy matcher
- [x] Add chart timeframe controls and multi-symbol dataset selection
- [ ] Add index/equity analysis presets
- [ ] Validate overlay behavior under vertical price-scale zoom and all browser sizes

**Exit criteria:** analysis is deterministic, reproducible, explainable, and evaluated without future-data leakage.

## Phase 3 — Scanner, watchlists, and alerts (in progress)
- [x] Historical multi-symbol CSV scanner
- [x] Provider-backed historical scanner fetch for up to 25 selected symbols
- [x] Browser-persistent watchlists and price-alert conditions
- [x] On-demand price alert evaluation against Upstox LTP quotes with stable deduplication
- [x] Optional browser notifications after explicit permission
- [x] Optional 1/2/5-minute LTP polling and alert evaluation while the browser tab is open
- [x] Latest-candle order-block touch, BOS/CHoCH, liquidity-sweep and FVG-fill event alerts (refresh-driven, not background)


**Exit criteria:** the user can monitor a chosen universe and receive useful, non-duplicated alerts. Current price alerts use manual on-demand provider LTP requests; they are not continuous streaming or background monitoring.

## Phase 4 — Backtesting and trading journal (in progress)
- [x] First deterministic order-block retest backtest with fees, slippage, risk sizing and conservative stop-first fills
- [x] Add candle-by-candle mark-to-market equity and drawdown reporting
- [ ] Expand strategy rules and add additional execution models
- [ ] Walk-forward and out-of-sample reporting
- [x] Browser-local trading journal for manual and imported backtest trades, with P&L summaries and notes
- [ ] Add chart snapshots and richer setup/risk fields
- [x] Export backtest trades and marked equity observations as CSV
- [x] Long-versus-short performance breakdown in backtest results
- [ ] Performance analytics by setup and market regime

**Exit criteria:** historical results are reproducible and clearly distinguish gross from net performance.

## Phase 5 — Product finish, security, and release
- [ ] Authentication and private access controls before any hosted exposure
- [ ] Persistent database for preferences, watchlists, alerts, and journal
- [x] Automated tests and CI gates (npm ci, npm audit, tests and production build)
- [x] Upgrade vulnerable Vite/Vitest dependency tree; latest audit reported zero vulnerabilities
- [x] Loopback-only frontend/API bind by default and ignore local environment secrets
- [x] Export/import validated browser-local watchlist, alert and journal backups
- [ ] Add error monitoring and shared rate-limit/cache storage
- [ ] Responsive UI polish, accessibility, and onboarding
- [ ] Hosted preview deployment only after explicit approval and security review

**Exit criteria:** stable private-use release with verified CI and no exposed credentials or unauthenticated public market-data API.

## Operating principles
- Asia/Kolkata for market timestamps and session display.
- No fabricated or unlabeled live data.
- Technical-analysis zones are heuristics, not proof of institutional orders or predictive signals.
- No broker order execution.
- Do not merge the feature branch into main without explicit approval.
