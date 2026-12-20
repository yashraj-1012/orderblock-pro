# Price-action detection engines

## Order blocks
The pure TypeScript engine in `src/lib/order-block.ts` consumes chronological OHLC candles and returns:
- confirmed swing-break events (bullish/bearish), classified as **BOS** (continuation/initial break) or **CHoCH** (break against the prevailing detected trend);
- candidate demand/supply blocks, selected as the last opposing candle before a qualifying break;
- a lifecycle status of fresh, mitigated, or invalidated based on later candles in the supplied history;
- a 0–100 strength score captured at detection time, with a weak/moderate/strong label.

## Zone-strength score

The initial score is deliberately a transparent heuristic, not a reversal probability or confidence estimate:
- displacement contributes up to 70 points, based on the break candle body relative to the average body of the preceding configured period;
- when current and comparison-period volume are all present and positive, relative volume contributes up to 30 points;
- when volume is missing or unusable, the score is normalized from displacement alone rather than treating missing volume as weak volume;
- labels are weak (0–39), moderate (40–69), and strong (70–100).

The score is computed using candles available at the break candle only. Appending later candles does not change it. Freshness and later mitigation/invalidation are shown separately and do not retroactively alter the score.

## Fair value gaps
The engine in `src/lib/fair-value-gap.ts` detects three-candle non-overlap patterns:
- bullish FVG: candle 3 low is above candle 1 high, with a bullish middle candle;
- bearish FVG: candle 3 high is below candle 1 low, with a bearish middle candle;
- optional minimum gap-size percentage filter;
- lifecycle status of open, partially-filled, or filled based on later candles.

FVGs are timestamped at the close of the third candle. Later candles update historical fill status; do not imply that the final status was known at detection time.

## Multi-timeframe confluence

`src/lib/multi-timeframe.ts` groups same-side, non-invalidated candidate zones when their price ranges overlap across distinct timeframe datasets. The implementation explores compatible zone alternatives across timeframes and selects the best globally compatible combination for each seed block, prioritizing timeframe coverage, overlap width, then combined strength. Deterministic tie-breaking makes results independent of upload order. The displayed confluence score is the share of uploaded timeframes represented in that overlap (for example, 2 of 3 = 67). Upload separate CSV files for 15-minute, 1-hour, and daily candles for the same symbol and comparable date range. The tool does not resample data automatically or verify that files refer to the same instrument; the user must ensure that inputs are comparable. Confluence is geometric price-zone overlap, not a probability, institutional-flow confirmation, or trade signal.

## Liquidity pools and sweeps

`src/lib/liquidity.ts` processes confirmed swing highs and lows chronologically, grouping repeated levels within a configurable percentage tolerance. A pool becomes observable only after its second confirmed touch; its reference price is fixed from those first two touches, so later pivots cannot reprice earlier sweep calculations. Once confirmed, subsequent candles are checked in sequence for a sweep. A buy-side sweep requires a later candle to trade above the pool and close back below it; a sell-side sweep requires a later candle to trade below and close back above. Pivots confirmed after a pool is swept start a separate candidate rather than changing the swept pool. The chart displays pool levels as horizontal dashed lines. This is a mechanical heuristic, not evidence of actual resting orders or participant intent.

## Anti-look-ahead rules
- A swing pivot is not available until its configured right-hand confirmation candles have closed.
- A structure break is timestamped at the candle that closes beyond the confirmed swing.
- An order block is emitted at that same break candle; later candles only update its lifecycle status.
- An FVG is emitted only after its third candle closes.
- Historical lifecycle status must not be presented as if it were known at the original detection time.

## Important limitations
- These are technical-analysis candidate zones inferred from OHLC data, not proof of institutional orders.
- Order blocks use close-through-swing structure breaks and a simple candle-body displacement threshold.
- FVG detection uses a basic three-candle non-overlap definition; it does not establish market intent or predict price direction.
- BOS/CHoCH classification is a simplified single-timeframe trend-state heuristic: the first break establishes direction as BOS; a break in the opposite direction is CHoCH and switches the detected trend. It is not a complete market-structure model and does not infer higher-timeframe context.
- The initial zone-strength score is a heuristic based on displacement and optional relative volume; it does not include retest quality or a statistical outcome model.
- The caller must supply clean, correctly adjusted OHLC data. Corporate actions and bad candles can distort zones.
- This is research tooling, not a trading signal or broker execution system.

## Run
```bash
npm install
npm test
npm run build
```

## Latest-candle structure alerts

`src/lib/analysis-alerts.ts` emits events only when confirmed on the final candle in the selected dataset: an active order-block zone touch, BOS/CHoCH, a confirmed liquidity sweep, or a partial/complete FVG fill. Event IDs include symbol, event reference and candle timestamp so polling the same candle produces stable IDs. The UI displays these events for the currently selected chart symbol. They are refresh-driven observations, not a background service; a new candle is evaluated only after the dataset is refreshed. They are technical-analysis heuristics, not proof of resting orders or trade recommendations.

## Backtest mark-to-market equity

The backtest now records one equity observation per processed candle. Marked equity includes realized capital plus open-position unrealized P&L, estimated with adverse exit slippage and round-trip fees at that candle's close. Maximum drawdown is measured from the running peak of this marked equity curve, not only from closed-trade balances. Any position still open at the end of the dataset is closed at the final candle close and the final curve point is reconciled to realized ending capital. This remains a bar-close approximation: it does not model intrabar portfolio valuation, funding, taxes, market impact, or partial fills.

## Chart timeframe resampling

`src/lib/resample.ts` aggregates lower/equal-timeframe OHLCV candles into 1m, 5m, 15m, 30m, 1h, 1d or 1w buckets. Intraday buckets align to the NSE 09:15 IST session open; daily buckets use IST calendar dates and weekly buckets begin on Monday in IST. It rejects upsampling when the minimum observed source-candle spacing is coarser than the selected target. Resampling changes candle granularity only; it does not create missing market observations.

## Backtesting

`src/lib/backtest.ts` provides a first deterministic order-block retest strategy. A candidate block must have been detected before a later candle touches its range and closes in the block's direction. Entry occurs at the next candle open. Stop placement uses the block boundary plus a configurable buffer; target distance uses the configured risk/reward multiple. Position size is risk-budget based and capped at 100% of current equity notional (no leverage).

Fees and adverse slippage are applied to both entry and exit. If one candle touches both stop and target, the engine assumes stop-loss first. It permits only one open position at a time and closes any remaining position at the final candle close. Signals are not entered on the candle that detects the block or on the same candle that closes a prior trade.

This is a simple research baseline, not an optimized strategy. It does not include taxes, exchange charges beyond the configured fee assumption, funding, market impact, partial fills, corporate-action adjustment, or intrabar tick sequencing. Maximum drawdown is calculated from closed-trade equity, not mark-to-market equity. Results are sensitive to the chosen dataset, interval, fees, slippage, and parameters; they are not forecasts or evidence of future profitability.

## Trading journal

The Trading journal screen stores completed manual trades and imported backtest trades in browser local storage. It calculates long/short net P&L from entry, exit, quantity and user-entered fees. Journal entries are local to the browser profile and are not synchronized or backed up remotely. Taxes and statutory charges are not calculated unless the user includes them in the fee amount.

## Historical stock scanner

`src/lib/scanner.ts` ranks multiple uploaded symbol datasets using a deterministic 0–100 heuristic. It combines the strongest non-invalidated order-block score, latest BOS/CHoCH direction, unfilled FVG counts, swept liquidity-pool counts, and distance to the nearest active demand/supply block. Results are sorted by score and then symbol for stable ordering. Upload filenames are normalized into symbols (for example, `RELIANCE.csv`).

The scanner only analyses user-uploaded historical OHLC data. The latest close is the last close in each file, not a live quote. The score is a research-ranking heuristic, not a probability, forecast, or trade recommendation. It does not compare returns across different candle intervals or verify that datasets share a common timeframe/date window.

## Public market-data adapter

`src/lib/market-data.ts` provides a provider-neutral browser adapter for public HTTPS JSON endpoints. Configure an endpoint URL template using `{symbol}`, `{interval}`, `{from}`, and `{to}` placeholders. The response must be either a candle array or an object with a `candles` array. Each candle uses `timestamp` (or `date`/`time`), `open`, `high`, `low`, `close`, and optional `volume`. At least eight chronological, unique candles are required.

Browser access requires CORS support from the provider. This adapter deliberately does not accept API keys or broker credentials. Providers that require authentication need a trusted server-side integration with secret storage, rate limiting, entitlement checks, and provider-specific adapters. The current feature is not a built-in NSE feed and does not establish that a provider's data is real-time, licensed for redistribution, or suitable for trading. The provider's timestamp and delay metadata should be independently verified.
