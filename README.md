# Charakk — Paper Trading Lab
An educational web app, not a brokerage or lender. No real money, deposits, securities orders, or payments. The game's companies and prices are made up. The true stories are real and link to their sources.

## How it plays

The app opens on **Today**, which always suggests exactly one next step. **Play** has three places that share one desk: the same score, companies, chart, order panel and clock. Learn it once and you know all three.

- **Kalari, one day.** The training ring. One made-up trading day at a time: $500, four companies, a few headlines. Guess what the news will do, say why you buy, pick an exit, then read what the day was really about. There are 21 kinds of days, from a quiet climb to a trapdoor, and they never run out.
- **A clean day** is four habits: plan an exit, risk at most $10, keep your word when the exit is reached, and have a reason. Profit isn't one of them. Replaying a day is practice and never counts.
- **Ankathattu, live.** The arena. Three clean days earn a seat. The best of them sets the starting money. Prices move every 30 seconds, and exits sell by themselves while you're away. Fall below $250 and one new clean day earns a second chance.
- **Simulator, one year.** The long game: 252 made-up days with headlines, fractions of shares, an exit and a goal. Add $50 once a day, or borrow a pretend $100 and feel what it does. A new year draws new prices.
- **The Sleeper** is the rival in all three: someone who bought everything at the start and went to sleep. Beating them is harder than it sounds.
- **Learn** has 29 true stories from market history, an album of the kinds of days you've met, six skills, the basics, chart tools and a private journal.
- **Me** shows how you trade: which of your reasons pay, how good your guesses are, and every finished day.

Every screen has its own address, so Back, reload and bookmarks work. How the days, the arena clock and older accounts behave is in the [game notes](ops/KALARI-SAMPLE.md).

## Also in the app

- **Accounts:** sign up with a username. The server saves each user's practice accounts separately. Profiles start private. An opt-in nickname and Academy score can appear on the public world leaderboard at `/leaderboard`. No account identifiers, balances, trades or journals are included. A learner qualifies after mastering one skill; ranking uses mastery, then first-try answers, then days practiced (daily decisions locked), and ties share ranks. Players can leave the board immediately under Me.
- **Daily decision:** scenario first, write a reason, lock one choice per UTC day, and reveal the hypothetical outcome, what each other choice would have led to, and a benchmark. Replay the fictional observations one at a time, then compare your saved plan and reason with the outcome and its risk lesson. Decisions persist privately and never place simulated or real orders. Fourteen fictional scenarios rotate. Past decisions and a day streak appear under the scenario; an earlier run of today's scenario stays hidden until today's choice is locked.
- **Virtual bank:** borrow a fictional $100 in the simulator and repay any time with available practice cash. The debt accrues 0.2% per advanced session, rounded up to a cent. Borrowing does not increase net equity.
- **Skills:** six interactive missions on contributions, position sizing, concentration, execution, leverage, and reviewing decisions. Tracks first-pass answers separately from mastery so retries are encouraged; a wrong answer gets a hint about that choice. Private, session-tagged plan/review notes help you learn from both trades and skipped trades.
- **Daily closes:** separate account in the simulator, optional Alpaca completed U.S. bars, not intraday quotes. With no configured feed, the option is hidden. If a configured feed is unavailable, the mode refuses price-dependent orders and offers the made-up year instead. Fees, slippage, dividends and corporate actions are not modeled.

Session steps illustrate fictional prices without invented timestamps or volume. Imported daily candles and private IEX minute candles are separate, read-only views. Every candle and its volume come from one source. No fallback combines feeds.

## Private US history

Choose **Learn → Charts → US history** in an authorized owner session. For password installations, this requires a separate [private history pin](ops/OWNER-RELEASE.md) and leaves login unchanged. This requests real, completed US stock or ETF sessions from [Market History](https://getmarkethistory.com/docs/guides/download-historical-price-data#free-download-no-key). It needs no account or API key. This private chart shows the most recent 16 available daily bars from the prior 50 calendar days. The date is the New York session date, using the [provider’s regular-session conventions](https://getmarkethistory.com/docs/bars/). The close date is explicit. Prices are unadjusted. A missing or invalid response shows an error and does not fall back to simulated values.

The [data license, section 5](https://getmarkethistory.com/docs/terms/#5-data-license) permits keyless internal research and prohibits redistribution of raw data. Only the single verified owner can use this view. Do not share access, publish price histories or expose the route to a wider audience. The process limits uncached requests to one per 31 seconds across the allowlist and caches each successful result in memory for six hours. A shared network address can still be rate limited. No history request is made until the user selects the tab.

## Optional IEX view

The [Alpaca Basic feed](https://docs.alpaca.markets/us/docs/about-market-data-api) covers IEX alone. Prices, spreads and volume can differ from consolidated US data. This view polls while visible and shows the last trade, available bid and ask, and up to 16 completed minute bars. No chart, trade or credentials are stored by the adapter.

The feature defaults to off. Only after confirming provider terms permit this private use, an authorized operator can supply CHARAKK_IEX_ENABLED=true and separate CHARAKK_IEX_KEY and CHARAKK_IEX_SECRET in the protected server environment. Require the verified Access owner or the linked native owner, with closed signup. Keep CHARAKK_MARKET_ENABLED=false for this setup. That separate legacy setting controls daily-close practice. Never include keys in client code or logs.

Only the authenticated owner can request GET /api/iex for the five supported symbols. Upstream reads are restricted to Alpaca data snapshots and bars with feed=iex. The server caches per symbol for 15 seconds including failures. The panel reports New York timestamps and marks trades or quotes older than 60 seconds and bars starting over 180 seconds ago as stale. Session indicators use weekday clock bounds. They cannot verify exchange holidays, early closes or trading halts. Failure clears the view. The IEX route cannot submit orders.

Choose **Learn → Charts → Live market** to open it. Run `python tests/desk-browser.py` after building with Chromium, Python Playwright, cryptography and OpenSSL. The loopback test uses disposable SQLite, signed fixture identities and a mock data provider. DESK_STAGE can point to an assembled release. The test requires no provider account.

## Historical CSV replay

Choose **Learn → Charts** and select a file you have permission to use. Imported bars stay in this browser view and clear on exit or reload. They never enter orders, account storage, missions or leaderboards.

Use UTF-8, unquoted comma-separated columns in any order with a header of `symbol,date,open,high,low,close,volume`. Omit the volume column for OHLC. This is separate from the operator CLI format.

- Use one uppercase ticker, oldest first, with unique YYYY-MM-DD session dates in America/New_York. Only past weekdays from 1900 onward are accepted, using the device clock.
- Use positive USD prices below $1 million with up to six decimal places. High and low must contain the open and close. Volume must be a nonnegative safe integer. Limit the file to 1 MiB and 10,000 bars.
- The chart starts with one row. **+1 day** reveals the next supplied row, and **Play** keeps going. The chart, scale and table use up to 16 revealed rows. Gaps stay empty of invented observations. Horizontal spacing represents rows.
- Charakk checks format and consistency. Verify the source, permissions, exchange holidays, adjustment basis and dates yourself. The full file is available to its owner in browser memory. This is a learning exercise without anti-cheating guarantees.

After building, run `python tests/imported-browser.py` with Playwright and Chromium (set CHROMIUM to override the executable). The isolated browser test uses invented prices only.

## Run on a development machine
Requires Node.js 24 and npm. From the repository root:

```sh
npm ci
npm run build
npm test
CHARAKK_SIGNUPS=open npm start  # isolated local development only
```

Open http://127.0.0.1:8095. Data is kept in a local SQLite file; do not commit it. The instance listens on loopback only. Add `CHARAKK_SYNTHETIC_ARENA=paper` before `npm start` to open Ankathattu.

## Later VM deployment
Use an isolated Node 24 service account, persistent writable database directory, and a dedicated HTTPS reverse-proxy vhost pointing to loopback port 8095 (or another verified unused port). Set `PUBLIC_ORIGIN` to the exact HTTPS origin, and match `PORT`. Signup defaults to closed. For an existing owner, keep `CHARAKK_SIGNUPS=closed` and follow the [release checklist](ops/OWNER-RELEASE.md). The legacy [one-time enrollment](ops/ENROLL.md) is for separate installations. Configure an ingress rate limit for sign-up/login before public access. Back up the database using SQLite-aware backups. Test health, account separation, restart persistence, and HTTPS cookies before opening to others. Do not expose the Node port or the database file to the internet. This app has no email password reset; do not reuse a real account password.

## Daily quote setup
Set `CHARAKK_MARKET_ENABLED=true` only after confirming the intended display is permitted by your data provider agreement. Supply `ALPACA_DATA_KEY` and `ALPACA_DATA_SECRET` as server environment variables. Do not commit credentials. The adapter only requests stock bars, filters incomplete sessions, and shows their actual session date. It never calls broker order endpoints. The default is synthetic replay, not live data.

## Build automation
GitHub Actions installs the pinned dependencies, builds the site, and runs the tests on main and pull requests. It does not log in to or deploy to the VM.

For an existing private account, [Access-only sign-in](ops/ACCESS.md) can replace the second login.

[In-app sign-in](ops/OWNER-RELEASE.md) adds owner-linked passkeys and OpenID Connect. For existing password accounts, supervised password-setup preserves normal sign-in while each new method is linked and tested. Keep the private gate active.
