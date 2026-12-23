# Historical pattern practice (candidate only)

This adds a signed-in read-only Historical practice market tab. It selects a U.S. symbol and an exact historical session, then reveals completed ten-minute intervals. The training chart cannot execute orders, update paper balances, or populate the Arena's price source. Keep existing Kalari/Arena and holdings intact. All test prices are fictional fixtures, not actual market data.

## Source contract and release gate

Ash accepts U.S.-only historical data, targeted at 150 liquid names and up to 365 days of history, not real-time trading. Prefer genuinely historical, attributed exchange observations; do not silently label one exchange as the consolidated U.S. market. The HF Data Library's compilation is CC BY 4.0 subject to IEX's terms and the academic/educational research purpose. The current official IEX terms were not independently retrieved; the legacy IEX site says direct historical PCAP downloads are unavailable. Nothing was downloaded or agreed to on Ash's behalf. No source is cleared for public activation by this candidate.

The operator installs a separate private data directory with no symlink components. Keep its files immutable and outside the web root. It includes manifest.json and the exact SHA-256-named session JSON files. The manifest is separately pinned at startup, must contain a source ID, source label, attribution text, minimum delay (at least 86400000 ms), version 1 and sessions. Each session contains sha256, issuerId, symbol, exchange, currency (USD), openMs, closeMs and availableMs. Times are aligned minutes except availableMs; all ms are UTC. The tape JSON is version 1 with sourceId, issuerId, symbol, exchange, currency, openMs, closeMs, availableMs, bars and verifiedEmptyMinutes fields. Bars contain startMs, open/high/low/close and volume. Do not mark absent bars as verified empty unless trusted coverage establishes no eligible trades. Missing coverage yields explicit unknown intervals, with no price fabrication. Use exchange-calendar evidence including half-days and DST.

Environment: CHARAKK_HISTORICAL_CHART=on, CHARAKK_HISTORICAL_DISPLAY_APPROVED=yes, CHARAKK_HISTORICAL_SOURCE=<approved-id>, CHARAKK_HISTORICAL_DIR=<absolute-private-dir>, CHARAKK_HISTORICAL_MANIFEST_SHA256=<exact-manifest-sha>. Leave off by default. Approval cannot be granted by the data file or browser. Never configure a fixture as publicly available historical market data.

The application must be built from the exact candidate via npm run build. The dependency-free runtime allowlist MUST include vm/history-chart.mjs, vm/delayed-session-tape.mjs, vm/intraday-market.mjs in addition to the prior compatible UTC runtime files. Do not restore the older binary once UTC Arena accounts exist; disable new allocation and the historical reference feature using the compatible runtime. A separate archive of genuine data and provider terms is needed before activation.

## Tests

npm test and npm run build; private Chromium via tests/history-reference-browser.py using synthetic source. Signed-in passes at 360 and 1366px, account isolation, user-facing source/date controls, stepwise reveal and no future prices, missing data, signed-out denial and cross-site refusal, no account mutation. Actual reproducible desktop grid collision fixed before final acceptance. No Oracle deployment or source connection performed.
