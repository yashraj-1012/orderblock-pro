# OrderBlock Pro — phased delivery roadmap

This roadmap targets a personal-use NSE market-analysis platform. It excludes broker order placement and automated execution. Market data must be sourced from a permitted provider; sample values must never be presented as live.

## Phase 1 — Market-data foundation (in progress)
- [x] Server-side Upstox historical candle adapter
- [x] Read-only Analytics Token support
- [x] NSE instrument-master search and automatic exact-symbol resolution
- [ ] Verify end-to-end historical candle retrieval with the owner's configured token
- [ ] Add provider health diagnostics, clearer data freshness labels, and resilient retry/error handling
- [ ] Add live quote/stream connection after validating account permissions and data terms

**Exit criteria:** a user can select supported NSE symbols, retrieve real provider candles, and see clear source, timestamp, and data-status metadata.

## Phase 2 — Analysis engine and chart workspace
- [x] Order blocks, BOS/CHoCH, FVG, liquidity pools
- [x] Zone strength and multi-timeframe confluence baseline
- [ ] Improve time-evolving zone lifecycle and remove look-ahead from historical liquidity grouping
- [ ] Improve multi-timeframe clustering and add trend/context filters
- [ ] Add chart timeframe controls, symbol selection, and overlays with robust zoom/scroll synchronization
- [ ] Add index and equity analysis presets

**Exit criteria:** analysis is deterministic, reproducible, explainable, and evaluated without future-data leakage.

## Phase 3 — Scanner, watchlists, and alerts
- [x] Historical multi-symbol CSV scanner
- [ ] Provider-backed automatic scanner refresh
- [ ] Persistent watchlists and saved scanner filters
- [ ] Price, zone-touch, BOS/CHoCH, and liquidity-sweep alerts
- [ ] Alert delivery preferences and deduplication

**Exit criteria:** the user can monitor a chosen universe and receive useful, non-duplicated alerts.

## Phase 4 — Backtesting and trading journal
- [ ] Rule-based strategy/backtest framework with fees, slippage, and position sizing
- [ ] Walk-forward and out-of-sample reporting
- [ ] Trade journal with setup, chart snapshot, rationale, and outcome
- [ ] Performance analytics and export

**Exit criteria:** historical results are reproducible and clearly distinguish gross from net performance.

## Phase 5 — Product finish, security, and release
- [ ] Authentication and private access controls before any hosted exposure
- [ ] Persistent database for preferences, watchlists, alerts, and journal
- [ ] Automated tests, CI gates, dependency/security review, and error monitoring
- [ ] Responsive UI polish, accessibility, and onboarding
- [ ] Hosted preview deployment only after explicit approval and security review

**Exit criteria:** stable private-use release with verified CI and no exposed credentials or unauthenticated public market-data API.

## Operating principles
- Asia/Kolkata for market timestamps and session display.
- No fabricated or unlabeled live data.
- Technical-analysis zones are heuristics, not proof of institutional orders or predictive signals.
- No broker order execution.
- Do not merge the feature branch into main without explicit approval.