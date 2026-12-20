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

## Instrument lookup and mapping

The Market Data screen now searches Upstox's official NSE BOD JSON instrument master. The server downloads the NSE master on demand, filters NSE equity and index instruments, caches it in memory for up to six hours, and returns a small search result set. Use **Add symbol** to add the display symbol to the scanner. When a candle request has no explicit entry in `UPSTOX_INSTRUMENT_MAP`, the server attempts an exact trading-symbol match from the same master and resolves its stable `instrument_key` automatically.

Explicit `UPSTOX_INSTRUMENT_MAP` entries take precedence over automatic resolution. This is useful for symbols whose display name does not exactly match the Upstox trading symbol. Only exact NSE equity/index matches are auto-resolved; ambiguous or unavailable symbols return an error instead of guessing. The instrument master is refreshed by Upstox around the start of the day and may change as instruments are listed or removed.

## Important constraints

Upstox's API usage policy restricts API market data to your own private use and prohibits redistribution/display to other users. Keep this project private-use only unless you obtain a suitable exchange-authorized data arrangement. Confirm current terms and your account's access before use.

Instrument lookup uses the public Upstox NSE BOD instrument master and does not require an API token. Historical candle retrieval still requires a configured Upstox token. The adapter reports data status as `unverified`; it does not claim that historical candles are live. The API must run server-side. Do not expose the unauthenticated MVP Node API publicly.

## Official references

- [Upstox Analytics Token](https://upstox.com/developer/api-documentation/analytics-token/)
- [Upstox Authentication](https://upstox.com/developer/api-documentation/authentication/)
- [Upstox API Usage Policy](https://upstox.com/developer/api-documentation/api-usage-policy/)
