# Candle data contract and CSV import

OrderBlock Pro uses a provider-independent candle shape:

- `timestamp`: Unix timestamp in milliseconds (UTC instant; timezone is represented by the source timestamp/offset).
- `open`, `high`, `low`, `close`: numeric prices.
- `volume`: optional non-negative numeric volume.

## CSV format

Required columns are `timestamp` (or `date`), `open`, `high`, `low`, and `close`. `volume` is optional. Header names are case-insensitive. Dates may be ISO-8601 strings or Unix seconds/milliseconds.

Rows must be in strictly increasing timestamp order with no duplicates. Invalid OHLC ranges and malformed numeric values are rejected rather than silently corrected.

Example file: `examples/sample-candles.csv`.

## Data integrity

The parser does not fetch market data or claim that imported data is live. Keep source, instrument, exchange, interval, adjustment policy, and retrieval time as metadata when integrating a provider. For NSE intraday data, preserve the exchange timezone and ensure candles are aligned to the selected interval.

Run tests with `npm test` and type-check/build with `npm run build`.
