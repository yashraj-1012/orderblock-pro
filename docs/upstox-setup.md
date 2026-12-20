# Upstox market-data setup (personal use)

The Upstox adapter uses the official Historical Candle Data V3 endpoint. It supports the app's 1m, 5m, 15m, 30m, 1h, 1d and 1w intervals. Historical candle calls require both dates and an Upstox instrument key.

## Recommended: read-only Analytics Token

For OrderBlock Pro's analysis-only use, generate an **Analytics Token** in Upstox Developer Apps and set it as the server-only environment variable:

- `MARKET_DATA_PROVIDER=upstox`
- `UPSTOX_ANALYTICS_TOKEN`: your Analytics Token (read-only; documented 1-year validity).
- `UPSTOX_INSTRUMENT_MAP`: JSON object mapping app symbols to Upstox instrument keys, e.g. `{"TCS":"NSE_EQ|INE467B01029"}`.

The adapter prefers `UPSTOX_ANALYTICS_TOKEN` when both token variables are set. The token is never returned to the browser. Do not paste it into chat, commit it, or place it in frontend environment variables.

Analytics Tokens are read-only and support the relevant market-data APIs. They are not used for order placement; this application does not implement broker orders.

## Standard access-token fallback

You may instead set `UPSTOX_ACCESS_TOKEN` if needed. The standard authorization-code token expires at 3:30 AM the following day, regardless of issue time. This MVP does not implement OAuth login or automatic token renewal, so a new token must be generated through Upstox's approved flow when it expires.

## Instrument mapping

The app's display symbols are not automatically converted into exchange instrument keys. Add verified keys for every symbol you want to scan. Index symbols need the exact Upstox index instrument keys too.

## Important constraints

Upstox's API usage policy restricts API market data to your own private use and prohibits redistribution/display to other users. Keep this project private-use only unless you obtain a suitable exchange-authorized data arrangement. Confirm current terms and your account's access before use.

The adapter reports data status as `unverified`; it does not claim that historical candles are live. The API must run server-side. Do not expose the unauthenticated MVP Node API publicly.

## Official references

- [Upstox Analytics Token](https://upstox.com/developer/api-documentation/analytics-token/)
- [Upstox Authentication](https://upstox.com/developer/api-documentation/authentication/)
- [Upstox API Usage Policy](https://upstox.com/developer/api-documentation/api-usage-policy/)
