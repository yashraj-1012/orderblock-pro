# Price-action detection engines

## Order blocks
The pure TypeScript engine in `src/lib/order-block.ts` consumes chronological OHLC candles and returns:
- confirmed swing-break events (bullish/bearish), classified as **BOS** (continuation/initial break) or **CHoCH** (break against the prevailing detected trend);
- candidate demand/supply blocks, selected as the last opposing candle before a qualifying break;
- a lifecycle status of fresh, mitigated, or invalidated based on later candles in the supplied history.

## Fair value gaps
The engine in `src/lib/fair-value-gap.ts` detects three-candle non-overlap patterns:
- bullish FVG: candle 3 low is above candle 1 high, with a bullish middle candle;
- bearish FVG: candle 3 high is below candle 1 low, with a bearish middle candle;
- optional minimum gap-size percentage filter;
- lifecycle status of open, partially-filled, or filled based on later candles.

FVGs are timestamped at the close of the third candle. Later candles update historical fill status; do not imply that the final status was known at detection time.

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
- Zone scoring and multi-timeframe confluence are not yet implemented.
- The caller must supply clean, correctly adjusted OHLC data. Corporate actions and bad candles can distort zones.
- This is research tooling, not a trading signal or broker execution system.

## Run
```bash
npm install
npm test
npm run build
```
