# Upstox market-data setup (personal use)

The Upstox adapter uses the official Historical Candle Data V3 endpoint for 1m, 5m, 15m, 30m, 1h, 1d and 1w intervals, plus the V3 LTP quote endpoint for on-demand last-traded-price requests. Historical candle calls require both dates and an Upstox instrument key.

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

Instrument lookup uses the public Upstox NSE BOD instrument master and does not require an API token. Historical candle retrieval still requires a configured Upstox token. The adapter labels results `historical-unverified` and includes the interval, requested date range, candle count, first/last candle timestamps and retrieval timestamp. The UI displays the latest returned candle in IST and explicitly labels it historical, not a live quote.

## Historical range limits and health diagnostics

The server validates real calendar dates and enforces Upstox V3 historical range limits before making a provider request:

- 1m, 5m and 15m: up to one month per request.
- 30m and 1h: up to one quarter per request.
- 1d: up to ten years per request.
- 1w: no fixed maximum range in the current V3 documentation.

The app currently asks for one date range per symbol and does not automatically split larger requests into multiple provider calls. Narrow the selected range when the server rejects it.

`GET /api/health` reports server-side provider configuration and credential type without returning secrets. It intentionally reports upstream connectivity as `not-checked`: a configured token is not proof that it is valid. A successful candle request is the actual connectivity check.

The Market Data screen can request LTP quotes for up to 25 symbols in one provider call. The Watchlist page can evaluate saved price conditions against those returned LTPs, optionally poll at 1, 2 or 5 minute intervals while the tab is open, and show browser notifications after the user grants permission. Monitoring stops when the tab is closed; it is not a WebSocket stream or server-side background service. Upstox LTP responses provide the last traded price, previous close, quantity and day volume, but this adapter labels them provider-reported and unverified rather than asserting an exchange timestamp or zero delay.\n\nThe API's cache and rate limiter are in-memory and per process. They are suitable only for a private single-instance MVP; add authentication and shared storage before any hosted/public exposure. The API must run server-side. Do not expose the unauthenticated MVP Node API publicly.

## Official references

- [Upstox Analytics Token](https://upstox.com/developer/api-documentation/analytics-token/)
- [Upstox Authentication](https://upstox.com/developer/api-documentation/authentication/)
- [Upstox API Usage Policy](https://upstox.com/developer/api-documentation/api-usage-policy/)
