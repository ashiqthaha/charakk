# Kalari and Ankathattu: game notes

How the training days, the live arena and older accounts work, for whoever runs or changes them. Everything here is fictional: no licensed prices, no market feed, no exchange connection.

## One desk for three games

Kalari, Ankathattu and the simulator are one screen (`app/desk.tsx`) with one chart (`app/chart.tsx`). Each game only says what its clock does and how an order fills. The chart tools under Learn use the same chart and clock. Change a part there and every game changes with it. `tests/one-desk-browser.py` compares the three part by part and fails when one of them drifts.

## Kalari: training days

- Every player gets the same endless road of days. Day n is generated once and saved under the key `V3-n`, which pins its prices, headlines and lesson. **Never edit a published day.** Accounts and finished days settle on it long after the fact. To change the days, add a new generation beside it. The tests hold hashes of published days.
- A day starts at 10:00 with $500 and runs in ten-minute steps to 16:00, or 13:00 on a half day. The browser only ever receives what is already known at that step. The kind of day, its lesson and its key stay on the server until the close.
- An order needs a reason. An exit is optional, but a day without one isn't clean. When an exit is reached, time stops until the player sells or openly breaks the promise.
- A clean day keeps all four habits: an exit on every buy, at most $10 at risk in one company, no broken promises, and no "just a feeling". Profit never matters. A day without a trade isn't clean, but it isn't a mistake either.
- Going back over a day is practice: same prices, new money, never counted.
- The close and its result commit in one SQLite transaction. Finished days are immutable: triggers refuse updates and deletes.

## Ankathattu: the live arena

Set `CHARAKK_SYNTHETIC_ARENA=paper` to open it. Real market and IEX flags, private history, owner access and native owner mode keep it closed. `CHARAKK_KALARI_V2` and `CHARAKK_ARENA_CLOCK` are no longer read. Remove them when convenient.

- Three clean days earn a seat. One +10% round under the first rules still counts too. The offer stays open until it is used, and the best qualifying day sets the stake. Shares still held are sold at that day's verified close.
- Prices print every 30 seconds on a fictional UTC clock (`utc-v2`) that is the same for everyone. The market rests from 12:00 to 12:10 and from 23:50 to midnight. An order fills at the next fair print after it, never at the price on screen, and expires at the close of its day.
- Exits sell at the first print that reaches them, also while nobody is looking. A price can jump past an exit, so the fill can be worse than the exit. Looking often or not at all gives the same result.
- Below $250 with nothing pending, a player is knocked down. One clean day finished after entering earns a fresh stake.

## Older accounts

No schema change and nothing to migrate. On first visit:

- A round in progress can be finished on its original prices, or left for day 1. An untouched one becomes day 1. Finished rounds stay listed under Me.
- An arena account from an earlier clock settles its waiting order on that clock, sells its shares at that clock's last price and joins the live market. A message says so.
- Simulator accounts keep the first published prices until they start over. Only new years draw their own.

**Going back is not safe once people have played.** Older releases cannot read `V3-n` days or the `utc-v2` clock, and they show simulator years at the wrong prices. Fix forward, or restore the database snapshot that the release script takes before each switch. Restoring loses everything played since.

## Local verification

Use Node 24, `npm ci --ignore-scripts`, `npm run build` and `npm test`. The browser tests need Python Playwright and Chromium, and create their own temporary databases:

```sh
python tests/mode-navigation-browser.py   # one next step, addresses, separate accounts
python tests/one-desk-browser.py          # the three games look and work alike, also by keyboard
python tests/order-panel-browser.py       # every way to buy and sell, in each game
python tests/kalari-browser.py            # a training day from headline to report
python tests/arena-browser.py             # the live arena on a clock the test moves
python tests/simulator-browser.py         # a whole year, the bank, real daily closes
python tests/connection-browser.py        # every screen when the connection drops and returns
OLD_STAGE=/path/to/built/51d695c python tests/upgrade-browser.py   # accounts made by the previous release
OLD_STAGE=/path/to/built/a506cc9 python tests/upgrade-browser.py   # accounts made by the public site of December 2026
```

Set `DESK_STAGE` to test an assembled release: copy the keep list in `ops/release-runner.sh` into an empty folder. `CAPTURES` names a folder for screenshots, `WIDTHS=360` runs one screen size, and `CHROMIUM` overrides the browser. No external data, credentials or production account are needed.
