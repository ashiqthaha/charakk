# One Charakk

The two lines of Charakk, the paper trading lab and the Kalari game, are one version again. No database migration.

- **One game, one desk.** Kalari, Ankathattu and the simulator now share the same screen: score, companies, chart, order panel, lists and clock. The chart tools under Learn use the same parts.
- **One clear next step.** The app opens on Today. The menu is Today, Play, Learn and Me, and every screen has an address, so Back and reload work.
- **Training days worth playing.** The Kalari has 21 kinds of days with headlines to judge, exits to keep and a report that separates a good decision from a lucky one. Before, two short price paths repeated and a +10% day was the only way forward.
- **The arena is earned by discipline.** Three clean days open Ankathattu, win or lose. The offer no longer disappears when you start another round, and a wiped-out account gets a second chance.
- **A live arena that works while you sleep.** Prices follow a seeded random walk with news instead of a wave you could read off the chart. Exits sell on the server.
- **Reasons to be curious.** 29 true stories from market history, each with a guess first and a source after. The Sleeper, who buys everything and does nothing, is there to beat.
- **The simulator no longer repeats.** New accounts and new years draw their own prices and headlines. Existing accounts keep theirs.
- **A lost connection is no dead end.** Every screen says what happened, whether anything changed, and offers to try again.
- **Releases start again.** The server now loads the private history files only when that feature is on. Before, a release built from the documented file list could not start.

Before releasing, read "Older accounts" in the [game notes](ops/KALARI-SAMPLE.md): going back to an older release is not safe once people have played.

Verified with Node 24 and Chromium at 320 to 1920 pixels, by touch, mouse and keyboard, with synthetic accounts and invented prices, including accounts created by the previous release. Production HTTPS, other browsers and physical devices remain unverified. Not deployed.

# Mission replay candidate 1

Built from main `cd99eb5` with mission sizing `d2066ad` and local daily replay `8e0f1e9`. No database migration.

- Same-origin browser signup and login forms retain their origin for the server check.
- Before locking a daily decision, learners can explore fictional position sizes. Edits stay in the browser and do not change the decision options or practice balance. The planned loss excludes costs and assumes the selected exit price.
- Locking reveals the full debrief first. Optional replay then steps through synthetic observations. Reloading returns to the saved debrief. Learners write reviews separately in Academy → Decision journal. Titles are trimmed and rendered as plain text.
- The [operator command](ops/DAILY-REPLAY.md) validates a local CSV and prints simulated bars through an inclusive cutoff. It validates even later rows and leaves learner accounts untouched. It supplies no live data or automatic refresh.

Local verification covers Node 24, Chromium at 360 × 800 with synthetic accounts and the synthetic CSV fixture. Production HTTPS, other browsers and physical devices remain unverified. This candidate has not been deployed.
