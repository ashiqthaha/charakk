# Kalari paper sample

Use the signed-in VM app, then Markets → Kalari. Choose one of four fictional companies. The account starts with $500 and three completed ten-minute intervals. Play advances one interval every two seconds at 1×, plus request time. Pause to review whole-share orders at the latest complete close. At the final step, the server saves a read-only result and closes orders. Open Finished rounds to see private results, newest first, in pages of five. Returning to the tab loads the persisted cursor paused.

Retry Same Session creates a fresh run with identical synthetic prices. New Session alternates between two server-defined fictional tapes. A runs from 09:30 to 16:00 Eastern and B has a different price path and closes at 13:00. Each starts at 10:00 with $500 and no holdings. Confirming either option during playback requires pausing first and discards unfinished progress. Finished results remain available.

Lume Glass has an intentional reporting gap at 10:10 in A and at the closing interval in B. Holding LUME at the B close exercises incomplete valuation. The last available price never substitutes for a missing closing quote. The chart labels intervals by end time. There is no licensed historical universe or market feed. The dated ranking and history helper from the market branch is tested independently and is not a source of orders. By default Ankathattu keeps the same company selector with quotes and orders locked.

## Sample accounting

The server stores one versioned SQLite row per user in kalari_sample_v1. A random run ID and monotonically increasing revision within that run bind every action to the reviewed state. The last advancement and the insert into kalari_rounds share a SQLite transaction. Each owner and run has one immutable record. Existing final-step runs from the earlier sample are archived at first access using the saved state with an unknown finish time. Previously discarded rounds cannot be reconstructed. Existing simulator and daily balances, profiles and journals are separate.

- Net return uses marked holdings plus cash less debt and contributions, divided by contributions. A withdrawal is added back only to measure that run’s performance. The sample offers no borrowing or extra deposits.
- Qualification requires at least 10% net return. The locked market accepts no new transfers. A legacy receipt remains credited once across restarts. Only the originating run adds the withdrawn cash back when computing performance. There is no automatic liquidation.
- A missing price on a holding blocks valuation and qualification. A stale action requires a reload. Playback stops on a hidden page or failure. An already submitted step can complete.

## Optional synthetic paper Arena

Set CHARAKK_SYNTHETIC_ARENA=paper on the normal authenticated VM runtime after reviewing the additive schema. Install only the keep list. Never include a preview proxy or demo provisioning. The previous preview flag value on does not activate this release. Real market and IEX flags, private history, owner access and native owner mode disable the Arena. The synthetic account has no real-feed destination. Remove the flag to disable the feature. Keep production data separate.

1. In synthetic A at 10:00 buy 20 KITE at $21.22. Play at 4× to the final interval. The sample ends at $574.80 in equity, +14.96%, with 20 shares still held.
2. Decline to leave the result untouched, or explicitly confirm one transfer. Cash only moves $75.60. Settle all includes $499.20 for the 20 shares at the verified $24.96 close. The server checks each final mark and the archived equity. Missing prices prevent either choice. Cash and holdings on the immutable scorecard are historical. No residual value can be claimed a second time. An earlier withdrawal blocks new credits.
3. Open Ankathattu and submit a paper buy. Each Next print advances this separate fictional clock ten seconds. The first event is ineligible, the second stale and the third eligible. A one-share KITE order fills at $18.45 on that third event. Cancellation, insufficient funds or a missing eligible event cannot produce a holding. The sample accepts one pending order per user. Only simulated prints determine fills. This is a manually stepped demonstration with no real exchange connection.

Run python tests/arena-browser.py for the opt-in flow with the same staged runtime. The test creates its own temporary SQLite database. It exercises both transfer choices, rejection, idempotent retries and the separate ledger through the signed-in VM routes.

## Local verification

Use Node 24, npm ci --ignore-scripts, npm run build and npm test. Copy the 15 paths listed in the keep array of ops/release-runner.sh into an empty staging directory, including vm/dist/kalari.mjs. Set DESK_STAGE to its absolute path and run python tests/kalari-browser.py using Python Playwright and Chromium. CAPTURES optionally names an output folder. No external data, provider credentials or production account are needed. The older 14-file manifest lacks the required server module.

This is a feature branch for review only. The preceding Kalari runtime does not understand tape B or enforce the final-step lock. Do not run it against upgraded sample state. A rollback needs a version that can read both tapes and preserve completed rounds, or a runtime with Kalari disabled. Do not overwrite the current database.
