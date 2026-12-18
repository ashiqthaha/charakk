# Kalari paper sample

Use the signed-in VM app, then Markets → Kalari. Choose one of four fictional companies. The account starts with $500 and three completed ten-minute intervals. Play advances one interval every two seconds at 1×, plus request time. Pause to review whole-share orders at the latest complete close. Lume Glass has an intentional gap at 10:10 ET. The last complete price is never used as a substitute. Restart discards this sample portfolio only. Returning to the tab loads the persisted cursor paused.

The server generates a fixed fictional session, 09:30–16:00 Eastern. The chart labels intervals by end time. There is no licensed historical universe or market feed. The dated ranking and history helper from the market branch is tested independently and is not a source of orders. Ankathattu keeps the same company selector with quotes and orders locked.

## Sample accounting

The server stores one versioned SQLite row per user in kalari_sample_v1. A random run ID and monotonically increasing revision within that run bind every action to the reviewed state. A conditional single-row update saves both sides of a transfer together. Existing simulator and daily balances, profiles and journals are separate.

- Net return uses marked holdings plus cash less debt and contributions, divided by contributions. A withdrawal is added back only to measure that run’s performance. The sample offers no borrowing or extra deposits.
- At 10% or higher, the user can confirm one transfer per account of a chosen amount of settled virtual cash. Paper trades settle immediately. There is no forced sale. The destination stays locked, with no reversal or onward spending in this slice. A restart preserves the receipt, prevents a second credit and starts a fresh score.
- A missing price on a holding blocks valuation and qualification. A stale action requires a reload. Playback stops on a hidden page or failure. An already submitted step can complete.

## Local verification

Use Node 24, npm ci --ignore-scripts, npm run build and npm test. Copy the 15 paths listed in the keep array of ops/release-runner.sh into an empty staging directory, including vm/dist/kalari.mjs. Set DESK_STAGE to its absolute path and run python tests/kalari-browser.py using Python Playwright and Chromium. CAPTURES optionally names an output folder. No external data, provider credentials or production account are needed. The older 14-file manifest lacks the required server module.

This is a feature branch for review only. Returning to the prior runtime leaves the isolated sample table unused. Do not overwrite the current database.
