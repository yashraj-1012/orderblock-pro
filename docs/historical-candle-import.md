# Historical candle import

OrderBlock Pro can analyse a user-supplied historical OHLCV CSV file in the browser.

## How to use

1. Open **Data import** in the left navigation.
2. Choose a CSV file exported from a market-data provider or charting platform.
3. Review the candle count, covered period, structure-break count, and detected demand/supply candidate zones.

No file is uploaded to a server by this feature. The CSV is read locally in the browser session.

## CSV contract

Required columns (case-insensitive): `timestamp` or `date`, `open`, `high`, `low`, and `close`. The `volume` column is optional.

Example:

```csv
timestamp,open,high,low,close,volume
2026-01-05T09:15:00+05:30,100,102,99,101,12000
2026-01-05T09:20:00+05:30,101,103,100,102,13500
```

Timestamps may be ISO-8601 dates or Unix seconds/milliseconds. Rows must be in strictly increasing timestamp order, without duplicates. OHLC values and volume are validated before analysis.

## Interpretation

Detected blocks are algorithmic candidate zones inferred from OHLC candles, confirmed swing breaks, and displacement. They are not proof of institutional orders and are not trading recommendations. A block's displayed historical status considers later candles present in the uploaded file; it should not be confused with the status that would have been known at the original detection time.

The default detection parameters are documented in [the engine guide](./order-block-engine.md).
