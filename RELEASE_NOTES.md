# Mission replay candidate 1

Built from main `cd99eb5` with mission sizing `d2066ad` and local daily replay `8e0f1e9`. No database migration.

- Same-origin browser signup and login forms retain their origin for the server check.
- Before locking a daily decision, learners can explore fictional position sizes. Edits stay in the browser and do not change the decision options or practice balance. The planned loss excludes costs and assumes the selected exit price.
- Locking reveals the full debrief first. Optional replay then steps through synthetic observations. Reloading returns to the saved debrief. Learners write reviews separately in Academy → Decision journal. Titles are trimmed and rendered as plain text.
- The [operator command](ops/DAILY-REPLAY.md) validates a local CSV and prints simulated bars through an inclusive cutoff. It validates even later rows and leaves learner accounts untouched. It supplies no live data or automatic refresh.

Local verification covers Node 24, Chromium at 360 × 800 with synthetic accounts and the synthetic CSV fixture. Production HTTPS, other browsers and physical devices remain unverified. This candidate has not been deployed.
