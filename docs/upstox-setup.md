# Upstox market-data setup (personal use)

The Upstox adapter uses the official Historical Candle Data V3 endpoint. It supports the app's 1m, 5m, 15m, 30m, 1h, 1d and 1w intervals. Historical candle calls require both dates and an Upstox instrument key.

## Required server environment

- `MARKET_DATA_PROVIDER=upstox`
- `UPSTOX_ACCESS_TOKEN`: your own Upstox API access token; never put it in frontend variables or commit it.
- `UPSTOX_INSTRUMENT_MAP`: JSON object mapping app symbols to Upstox instrument keys, e.g. `{"TCS":"NSE_EQ|INE467B01029"}`.

The app's display symbols are not automatically converted into exchange instrument keys. Add verified keys for every symbol you want to scan. Index symbols need the exact Upstox index instrument keys too.

## Important constraints

Access tokens expire according to Upstox's authentication rules and must be refreshed through the approved login flow. This MVP adapter does not implement OAuth login or token refresh yet. Do not paste access tokens into chat or browser code.

Upstox's API usage policy restricts API market data to your own private use and prohibits redistribution/display to other users. Keep this project private-use only unless you obtain a suitable exchange-authorized data arrangement. Confirm current terms and your account's access before use.

The adapter reports data status as `unverified`; it does not claim that historical candles are live. The API must run server-side. Do not expose the unauthenticated MVP Node API publicly.
