# Charakk — Paper Trading Lab
An educational web app, not a brokerage or lender. No real money, deposits, securities orders, or payments.

- Sign up with a username. The server saves each user’s practice accounts separately. Profiles start private. An opt-in nickname and Academy score can appear on the public world leaderboard at `/leaderboard`. No account identifiers, balances, trades or journals are included. A learner qualifies after mastering one mission; ranking uses mastery followed by first-try answers, and ties share ranks. Players can leave the board immediately in Profile.
- **Today’s Mission:** scenario first, write a reason, lock one choice per UTC day, and reveal the hypothetical outcome and benchmark. Replay the fictional observations one at a time, then compare your saved plan and reason with the outcome and its risk lesson. Decisions persist privately and never place simulated or real orders. Six fictional scenarios rotate.
- **Market replay:** synthetic quotes across 252 sessions; fractional buy/sell orders, holdings, and a ledger. Start with $500 virtual cash and add $50 once per session.
- **Virtual bank:** borrow a fictional $100 in replay and repay any time with available practice cash. The debt accrues 0.2% per advanced session, rounded up to a cent. Borrowing does not increase net equity.
- **Academy:** six interactive missions on contributions, position sizing, concentration, execution, leverage, and reviewing decisions. Tracks first-pass answers separately from mastery so retries are encouraged. Private, session-tagged plan/review notes help you learn from both trades and skipped trades.
- **Risk check:** the desk shows the largest holding as a percentage of cash plus positions, not a recommendation or a complete diversification measure.
- **Daily closes:** separate account, optional Alpaca completed U.S. bars, not intraday quotes. With no configured feed, this mode refuses price-dependent orders. Fees, slippage, dividends and corporate actions are not modeled.

## Historical CSV replay

Choose **Trade desk → Historical CSV** and select a file you have permission to use. The simulator opens by default. Imported bars stay in this browser view and clear on exit or reload. They never enter orders, account storage, missions or leaderboards.

Use UTF-8, unquoted comma-separated columns in any order with a header of `symbol,date,open,high,low,close,volume`. Omit the volume column for OHLC. This is separate from the operator CLI format.

- Use one uppercase ticker, oldest first, with unique YYYY-MM-DD session dates in America/New_York. Only past weekdays from 1900 onward are accepted, using the device clock.
- Use positive USD prices below $1 million with up to six decimal places. High and low must contain the open and close. Volume must be a nonnegative safe integer. Limit the file to 1 MiB and 10,000 bars.
- The chart starts with one row. Next day reveals the next supplied row. The chart, scale and table use up to 16 revealed rows. Gaps stay empty of invented observations. Horizontal spacing represents rows.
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

Open http://127.0.0.1:8095. Data is kept in a local SQLite file; do not commit it. The instance listens on loopback only.

## Later VM deployment
Use an isolated Node 24 service account, persistent writable database directory, and a dedicated HTTPS reverse-proxy vhost pointing to loopback port 8095 (or another verified unused port). Set `PUBLIC_ORIGIN` to the exact HTTPS origin, and match `PORT`. Signup defaults to closed. For a private pilot, explicitly set `CHARAKK_SIGNUPS=closed` and use [one-time enrollment](ops/ENROLL.md). Configure an ingress rate limit for sign-up/login before public access. Back up the database using SQLite-aware backups. Test health, account separation, restart persistence, and HTTPS cookies before opening to others. Do not expose the Node port or the database file to the internet. This app has no email password reset; do not reuse a real account password.

## Daily quote setup
Set `CHARAKK_MARKET_ENABLED=true` only after confirming the intended display is permitted by your data provider agreement. Supply `ALPACA_DATA_KEY` and `ALPACA_DATA_SECRET` as server environment variables. Do not commit credentials. The adapter only requests stock bars, filters incomplete sessions, and shows their actual session date. It never calls broker order endpoints. The default is synthetic replay, not live data.

## Build automation
GitHub Actions installs the pinned dependencies, builds the site, and runs the tests on main and pull requests. It does not log in to or deploy to the VM.

For an existing private account, [Access-only sign-in](ops/ACCESS.md) can replace the second login.
