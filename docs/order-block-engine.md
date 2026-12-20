# Order Block Engine — first implementation

## What it does
The pure TypeScript engine in `src/lib/order-block.ts` consumes chronological OHLC candles and returns:
- confirmed swing-break events (bullish/bearish structure breaks);
- candidate demand/supply blocks, selected as the last opposing candle before a qualifying break;
- a lifecycle status of fresh, mitigated, or invalidated based on later candles in the supplied history.

## Anti-look-ahead rules
- A pivot is not available until its configured right-hand confirmation candles have closed.
- A structure break is timestamped at the candle that closes beyond the confirmed swing.
- The order block is emitted at that same break candle; later candles only update its lifecycle status.
- A historical status must not be presented as if it were known at the original detection time.

## Important limitations
- These are technical-analysis candidate zones inferred from OHLC data, not proof of institutional orders.
- The first version uses close-through-swing structure breaks and a simple candle-body displacement threshold.
- It does not yet classify CHoCH versus BOS, detect fair-value gaps, score zones, or process multi-timeframe confluence.
- The caller must supply clean, correctly adjusted OHLC data. Corporate actions and bad candles can distort zones.
- This is research tooling, not a trading signal or broker execution system.

## Run
```bash
npm install
npm test
npm run build
```
