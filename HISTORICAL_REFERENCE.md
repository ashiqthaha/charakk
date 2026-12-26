# Historical pattern practice (candidate only)

Historical practice uses a signed-in read-only chart with an optional private Academy notebook. It selects a U.S. symbol and an exact historical session, then reveals completed ten-minute intervals. The optional paper exercise uses local arithmetic only. It cannot place account orders, update persistent balances or populate the Arena price source. Keep existing Kalari/Arena and holdings intact. All test prices are fictional fixtures, not actual market data.

With display approval enabled, the signed-in Kalari and simulator desks offer Start guided drill and Practice notebook. Opening the desk reads no session prices. A guided start draws one hidden session at step zero without loading the default instrument first. Opening the notebook reads saved observations in place. Neither shortcut changes the remembered desk, writes a practice result or enables the optional exercise.

In the private notebook, filter by objective, UTC session date or a case-insensitive keyword. Select two observations across filters and choose Review pair to read first impressions alongside reflections. These controls work only on loaded notes. Closing the notebook or hiding the tab clears the review and filters. Reopening checks the signed-in session. No review data is exported or added to prediction scores.

After revealing the instrument and date in a blind drill, choose Keep session for repeat practice. The private notebook holds up to 50 session references independently of observations. Reopen session starts an identified guided replay at zero. Reopening replaces unsaved drill work. Forget removes only the reference.

The server derives identity from an approved, pinned step-zero view. Only the source ID, manifest and tape hashes, symbol, exchange and session boundaries are kept. Reopening rechecks the manifest bytes, account scope, reference and tape. A changed catalog requires a new deliberate selection even if the symbol and date still exist. Repeat views have no exercise, recap export or comparison save. The optional Academy field uses the existing notebook revision and does not require a SQLite schema change.

## Independent exercise permission

The normal 18-file chart runtime excludes the exercise implementation.
Keep CHARAKK_HISTORICAL_EXERCISE_APPROVED unset. An approved pinned historical
chart and private notebook work independently. Existing chart approval,
provenance, custody and display restrictions still apply. This change grants
no rights and records no agreement on behalf of a user or operator.

Only after independent permission for the intended exercise and audience,
a separate full 19-file runtime can include vm/dist/exercise-client.js.
Only the exact server setting `CHARAKK_HISTORICAL_EXERCISE_APPROVED=yes`
together with the existing chart gates selects that asset and the signed-in
page flag. All other values leave the exercise off. Setting yes with the
optional file absent and the chart enabled fails startup. Do not set it on
the chart-only package. Keep assets behind the VM handler, outside any
public static directory. No CDN caching of private pages or assets.

The signed-in client sends `X-Charakk-History: 2` for the read-only history
protocol. Use that version header for catalog and session QA. It confers no
permission. The exercise additionally requires the server page flag and
confirmation from historical responses. There is no order endpoint. Old
clients must reload. After disabling, the next successful history response,
navigation back to the historical view or document reload removes the
exercise. A previously loaded offline document can still calculate locally
until it contacts the server or is closed. No server can recall those bytes.

Keep the old immutable da18c99 package only for compatibility testing. It
enabled the exercise with chart approval alone. Never use it for chart-only
rollback. Preserve the approved reader, database backup and independent
staging gates. Do not repurpose the earlier pinned staging script.

Test the full runtime from its extracted runtime directory with Python
Playwright, Chromium and Node 24. Pass the original extracted da18c99 kit root
to also rehearse retirement of an already open previous browser.

```sh
python3 ../qa/history-exercise-gate.py "$PRIOR_KIT"
python3 ../qa/history-wallet-browser.py
```

## Optional $50 historical exercise

Open **Try $50 paper exercise** beneath the chart in a manual replay when separately enabled.
Pause on the latest revealed observed interval. Choose Buy or Sell, enter shares
in thousandths, review the cash change and confirm. The exercise starts with
$50 of hypothetical cash, zero shares and no connections to account orders.
It uses the exact decimal close in the verified response, which may have more
precision than the two-decimal chart labels. Buy costs round up to cents and
sale proceeds round down. No fractional sale can return less than one cent.
The 10,000-share holding limit, available cash and current holdings bound each
exercise. No borrowing, fees, slippage, forced sale or unobserved fills.

The total is cash plus the rounded-down value of held shares at that close.
When held shares lack a current quote, the value is unavailable. A gap never
uses the last observed price. Rewind hides the exercise state until you return
to the latest revealed interval. Changing intervals, playing or hiding the
exercise clears any pending confirmation. Hiding keeps the wallet in memory.
Restart, changing sessions, leaving historical practice or reloading clears it.
No exercise activity is sent to the server, journal, comparison or leaderboard.

The historical display gate remains in force. Review source permission for
this educational exercise before activation. All browser test bars are
fictional. Run `tests/history-wallet-browser.py` with Python Playwright,
Chromium and Node 24 from an isolated built runtime.

## Find a practice session

In manual practice, select an instrument and enter a UTC opening year, month or day (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`). Date range includes both endpoints and allows either end to stay blank. Clear dates restores the full list. Filtering uses the existing session list and keeps your current drill even when the date falls outside the filter. Choose a different session, open a single match or pick a random alternative within the matches to start at step zero. Blind practice hides the date controls.

## Source contract and release gate

Ash accepts U.S.-only historical data, targeted at 150 liquid names and up to 365 days of history, not real-time trading. Prefer genuinely historical, attributed exchange observations; do not silently label one exchange as the consolidated U.S. market. The HF Data Library's compilation is CC BY 4.0 subject to IEX's terms and the academic/educational research purpose. The official [IEX Historical Data Terms of Use](https://www.iex.io/legal/hist-data-terms) were directly reviewed December 23, 2026: downstream sharing must carry IEX attribution; IEX retains proprietary rights, disclaims accuracy and imposes indemnity, and the observations do not represent other venues. The [HF Data Library terms](https://hfdatalibrary.com/pages/terms), effective October 10, 2026, cover educational research, attribution, account accuracy/security, downstream notice, and indemnity. The importer and downloader do not accept or waive terms for the operator and do not auto-activate. On December 23, 2026 the operator expressly approved the educational terms and obtained genuine raw files separately. The repository and this source archive include no downloaded market-data files.

The operator installs a separate private data directory with no symlink components. Keep its files immutable and outside the web root. It includes manifest.json and the exact SHA-256-named session JSON files. The manifest is separately pinned at startup, must contain a source ID, source label, attribution text, minimum delay (at least 86400000 ms), version 1 and sessions. Each session contains sha256, issuerId, symbol, exchange, currency (USD), openMs, closeMs and availableMs. Times are aligned minutes except availableMs; all ms are UTC. The tape JSON is version 1 with sourceId, issuerId, symbol, exchange, currency, openMs, closeMs, availableMs, bars and verifiedEmptyMinutes fields. Bars contain startMs, open/high/low/close and volume. Do not mark absent bars as verified empty unless trusted coverage establishes no eligible trades. Missing coverage yields explicit unknown intervals, with no price fabrication. Use exchange-calendar evidence including half-days and DST.

Environment: CHARAKK_HISTORICAL_CHART=on, CHARAKK_HISTORICAL_DISPLAY_APPROVED=yes, CHARAKK_HISTORICAL_SOURCE=<approved-id>, CHARAKK_HISTORICAL_DIR=<absolute-private-dir>, CHARAKK_HISTORICAL_MANIFEST_SHA256=<exact-manifest-sha>. Leave off by default. Approval cannot be granted by the data file or browser. Never configure a fixture as publicly available historical market data.

The application must be built from the exact candidate via npm run build. The dependency-free runtime allowlist MUST include vm/history-chart.mjs, vm/delayed-session-tape.mjs, vm/intraday-market.mjs in addition to the prior compatible UTC runtime files. Do not restore the older binary once UTC Arena accounts exist; disable new allocation and the historical reference feature using the compatible runtime. A separate archive of genuine data and provider terms is needed before activation.

## Tests

npm test and npm run build; private Chromium via tests/history-reference-browser.py using synthetic source. Signed-in passes at 360 and 1366px, account isolation, user-facing source/date controls, stepwise reveal and no future prices, missing data, signed-out denial and cross-site refusal, no account mutation. Actual reproducible desktop grid collision fixed before final acceptance. No Oracle deployment or source connection performed.

## Official source acquisition and conversion

The provider's official [API reference](https://hfdatalibrary.com/pages/api) uses
a verified account, private API key, RAW one-minute CSV token then download. The
[Raw/Clean documentation](https://hfdatalibrary.com/pages/versions) and [dictionary](https://hfdatalibrary.com/pages/dictionary)
define Eastern-time minute timestamps and columns. Use only Raw: the Clean
centered-window outlier test uses information on both sides of each bar and
would introduce look-ahead into this practice interface. Prices and volume
are split-adjusted, not raw as-traded prices or consolidated prices.

Only after the operator has accepted both provider/exchange terms and verified
a legitimate key, set CHARAKK_HF_API_KEY securely in the downloading process.
Do not enter it into a command argument, repository, log, manifest, or browser.
The operator-only stdlib client can fetch the selected tickers with official
signed RAW CSV flow and limited pacing. No redirect or untrusted URL followed.

```sh
python3 ops/fetch-hf-raw.py --terms-approved yes --symbols AAPL,MSFT --output /private/hf-raw-YYYYMMDD
```

The output receipt includes acquisition UTC, each file SHA-256 and names;
no API keys or signed URLs are recorded. Before importing, check each
symbol belongs to the same issuer across the selected dates (ticker reuse
must not mix securities) and create a reviewed import plan JSON:

```json
{
  "version": 2,
  "acquiredAt": "COPY VERIFIED UTC FROM DOWNLOAD RECEIPT",
  "calendar": {
    "start": "2026-01-01",
    "end": "2026-12-31",
    "evidence": ["https://www.iex.io/resources/trading/trading-hours-holidays"],
    "days": "COPY COMPLETE days OBJECT FROM ops/calendars/iex-2026.json"
  },
  "symbols": [{
    "symbol": "AAPL",
    "issuerId": "REVIEWED-STABLE-ISSUER-ID",
    "identityEvidence": "https://REVIEWED-ISSUER-INFORMATION",
    "file": "AAPL_raw.csv",
    "acquiredAt": "COPY SAME VERIFIED BATCH RECEIPT UTC",
    "basis": "hf-iex-raw/split-only/2026-10-06",
    "sha256": "COPY MATCHING RAW DOWNLOAD SHA256"
  }]
}
```

Version 2 plans require an independently reviewed RAW receipt for each file.
Match the exact symbol, file, SHA-256 and receipt UTC. The basis string is
Charakk's local review label for the [October 6 correction](https://hfdatalibrary.com/pages/issues).
The CSV cannot prove its adjustment history. Confirm the source version
independently and retain that evidence with the receipt. If unknown, stop.
Use a separate import per receipt. Only receipts from October 7 Eastern
onward qualify because the correction time on October 6 is uncertain.
Never relabel older files. New manifests commit to the private report
(excluding the circular manifestSha256 field). The merger requires these
commitments, so unversioned batches need a fresh verified import before merging.
Retain the original approvals and pins separately for any older releases.

The supplied 2026 calendar was verified from IEX's own equities schedule
and Dec 24 announcement. It has 251 sessions, two abbreviated days (Nov 27
and Dec 24), and is intentionally bounded to the 2026 calendar year.
It is a scheduled calendar; for exceptional halts/closures confirm operational
coverage rather than infer no trades from holes. No data outside the reviewed
calendar is admitted. The operator may substitute a similarly verified,
complete 365-day calendar for multi-year imports.

```sh
python3 ops/import-hf-reference.py --plan /private/reviewed-plan.json --input /private/hf-raw-YYYYMMDD --output /private/historical-candidate-YYYYMMDD
```

Check the private report's closed calendar dates and each symbol's
sourceUnavailable dates. The latter are open sessions past the delay window
with no usable observations. They cannot prove that no trades took place.
The December 24, 2026 errata include November 25, 27 (early close), 30,
December 10 and 13 ticker-specific gaps including BAC on May 4. Keep these
dates open on the calendar. Only actual reviewed observations may restore
a session after repair. Do not require an old session count.

The import validates exact pinned RAW CSV bytes, timestamps against the redundant Date/Time columns when both are present, and Eastern zone including DST, explicit calendar days, early closes,
bounded price/volume and issuer/file mapping. Identical duplicates are
counted; conflicting/invalid observations and absent minutes remain unknown.
Out-of-session, holiday and <24h delayed rows are excluded. There is no
forward fill or fabricated price. This writes a *new private directory only*,
content-addressed tape files, import report, then manifest last. It cannot
activate the chart. The source terms and attribution links appear on the
historical page. The operator must independently approve public educational
display and configure the previously documented manifest gate; do not expose
unverified data or route reference values into any broker or account order engine.

Test: `npm test`, `npm run build` and `LD_LIBRARY_PATH=/tmp python3 tests/hf-import-browser.py`
in a disposable local environment. The private browser uses fictional RAW CSV
fixtures through the actual importer/server, not real IEX data. The direct
provider network account and Oracle acceptance remain pending.

## Optional prediction drill

After revealing an observed ten-minute candle, the user may choose Up,
Down, or Unchanged before revealing the next interval. The drill grades
the next immediately adjacent observed close relative to the prior close,
at the same cent precision displayed on the chart. Missing and verified
no-trade intervals are explicitly unscored, not losses; a gap cannot
serve as the prior price. No price is inferred. Back navigation cannot
score an already-revealed interval again. Restart or symbol/date change
clears the in-memory practice results. This is personal feedback, not a
server-verified leaderboard, investment advice, trade or balance action.
The only data requested is the existing progressively revealed historical
view. The data approval gate is unchanged, and no genuine market data is
included in the fixture or release kit.

The prediction drill has direct logic tests and a fixture-only actual
runtime browser test at 360/1366 px, including direction outcomes, missing
coverage, repeated reveal, source reset and unchanged account state.


## Observed provider CSV format (December 23, 2026)

The actual authenticated browser RAW one-minute CSV uses seven columns:
`datetime,Open,High,Low,Close,Volume,source`. The importer accepts that exact
header or the previously documented nine-column header with both Date and
Time. It never accepts one redundant field without the other, duplicate
columns, an unexpected source, or a guessed format. The naive datetime
is Eastern under the provider's documented dictionary; calendar boundaries
continue to come from the verified IEX exchange schedule. The source
publishes an infrastructure-delay notice; use dates actually present in
each downloaded ticker, never infer freshness from the website update
timestamp. No actual data is committed to GitHub. Data access/activation
and deployment remain independent.

### Incremental import batches

An operator can import reviewed, distinct symbol groups independently using the
same source identity, attribution, and calendar standards. After validating the
raw CSVs, combine two or more original importer output directories using:

```sh
node ops/merge-hf-reference.mjs /private/new-catalog \
  /private/import-batch-1 MANIFEST_SHA256_1 \
  /private/import-batch-2 MANIFEST_SHA256_2
```

The merger requires exact manifest pins, private operator-owned paths, matching
source terms, original import reports and distinct ticker/issuer identities.
It validates every tape through the existing historical chart reader,
preserves all exact tape bytes, and creates a fresh manifest last. It does
not overwrite an existing output, supply missing candles, enable a data
source, mutate accounts, or change any trading price. Keep the original
import reports and source evidence; the merge report records the batch pins
and input provenance. For expansion, merge the original disjoint batches
rather than feeding the resulting combined directory back to the merger.

### Private data transfer before activation

Transport the reviewed catalog as a private archive (not a Git object). The
operator separately retains the archive SHA-256 and the manifest SHA-256.
Before enabling the reference on the destination, run as the intended
historical data reader under a private non-symlink parent directory:

```sh
python3 ops/install-hf-reference-archive.py /private/catalog.tar.gz \
  ARCHIVE_SHA256 MANIFEST_SHA256 /private/new-catalog
```

This helper verifies both pins, bounds compressed and inflated sizes, rejects
non-regular, duplicate and unexpected paths, hashes each tape, checks source
and provenance, and publishes the verified manifest last in a new private
directory. It never changes a running service, environment, accounts, flags,
existing data or prior release. Operator review must still verify source terms
and run the actual historical chart reader across the data before enabling the
separate historical reference flag. No claims of a real-time or consolidated
data feed are permitted.

### Finding a session in the full reference catalog

The Historical practice screen now offers a symbol search, retaining the
currently playing instrument and score until the learner explicitly selects a
different one. “Choose random session” selects a different exact recorded
session for the current instrument, starts the reveal cursor at zero and
clears the local prediction score. It does not sample prices, alter the
catalog, introduce synthetic candles, or mutate paper accounts. The full
150-instrument catalog remains searchable even after a filter returns no
matches.

The catalog endpoint reports first and last admitted session timestamps; the
reference screen presents those actual archive dates instead of describing
the fixed file as a rolling feed. Missing IEX intervals remain unknown, and
the attribution includes the inline IEX terms link plus HF terms. The
currently verified 150-stock 2026 archive spans Jan 2 through Dec 11; this
does not assert a complete 365-day period or current prices.

## Timed reference playback
Manual stepwise reveal remains the default. An optional playback control advances
one ten-minute interval after the previous response arrives at slow (4 sec),
normal (2 sec) or fast (1 sec) pace. Pause cancels the next timer, and a failed
response, last interval or new symbol/session stops playback. Choosing a
prediction disables Play until it is revealed or cleared; automatic reveals
do not grade guesses. No future interval is prefetched and no account/order
state is written. Synthetic fixture browser tests exercise pause, end, session
switch and sequential request order; genuine private 150-symbol archive test
exercises play/pause and existing pattern practice.

## Review pattern-recognition mistakes
Once predictions have been graded, a collapsed review table lists each
attempt's interval/end time, guess, observed direction and outcome. Mistakes
only filters incorrect attempts; missing-price outcomes remain unscored.
Review opens only a previously verified interval, disables regrading while
behind the last revealed step, and offers return to the latest verified
interval. No new price observations, account state or persistent analytics
are included. Restart and changing session clear the review. Synthetic and
genuine private archive browser fixtures exercise review, return, no regrade
and unchanged accounts.

## Reviewed rolling 365-calendar-day window
The December 12, 2025 through December 11, 2026 calendar is available as
`ops/calendars/iex-rolling-20251212-20261211.json`. IEX's December 10, 2025
[holiday notice](https://iextrading.com/alerts/#/323) specifies a 13:00 Eastern
regular close on December 24 and a full holiday on December 25; its
[December 18 reminder](https://iextrading.com/alerts/#/324) confirms ordinary
hours resume December 26. The 2026 scheduled calendar is unchanged. The
bounded calendar has 365 calendar days, 251 scheduled sessions and two
early closes (2025-12-24 and 2026-11-27). Actual source gaps remain excluded
or unknown rather than treating scheduled days as proof of observed data.
Existing tape hashes should be compared against a fresh expanded import,
and activation must wait for a pinned private archive and normal release
checks. Dates do not imply all listings traded on all sessions.

## Personal practice recap
After making a prediction, open Practice recap to compare correct, incorrect
and unscored guesses for Up, Down and Unchanged. Only already verified
first attempts in this run are included; missing observations are not wrong
answers. A short optional reflection can be downloaded with the counts as a
personal text file. The file contains no raw tape, candle prices, account,
trade, balance or login information. No server write, new market request,
leaderboard or investment recommendation is produced. The current run and
reflection reset when you restart or choose another session; download first
if you want to keep them. Genuine IEX recaps identify the historical source
and link its terms. This is personal educational reference only.

## Exchange-local clock
The historical chart defaults to New York exchange time (ET) and supports
UTC as an explicit alternative. The displayed session window, revealed
candle end labels, chart ticks and prediction review times all use the same
clock. The source's exact UTC boundaries are the authority: DST and actual
shortened sessions are formatted without inventing more intervals. Switching
the display zone keeps the current verified replay and score unchanged and
does not fetch another tape interval. This is not a live market clock.

## Recover interrupted history reads
Catalog and date errors offer a retry without changing the selected instrument. A
failed replay request stops playback and offers Retry this interval, requesting
only that same pinned step. Previously confirmed scores and reflection are
retained; a failed pending prediction is not scored. Returning to an already
verified interval does not regrade it. The UI verifies session identity, interval
count, boundaries, and data coverage before showing any candles. Mismatched or
future windows are refused even if a response says it is historical. The account,
paper positions and archive are unchanged.

## Blind pattern drill
Start a blind drill to have the server draw an available instrument and
session. Before you reveal the identity, the drill sends only an opaque
handle, feed category, duration and requested replay prefix with elapsed
times. The chart starts empty. Each advance unlocks one more ten-minute
interval and rewinding shows only the shorter prefix. Gaps stay visible.
Source attribution remains visible. Prices can still be recognizable and
the approved manual archive remains separately available.

Reveal the identity to see the instrument and date, keep the session for
identified repeat practice or download a recap. Restart draws the same
session with a fresh handle. A new draw in another tab replaces the
previous drill for that login. Save any notes you want before switching.
The optional paper exercise stays unavailable during blind practice.

After reloading the signed-in page, choose **Resume blind drill** to return
to the last interval served, including a rewind. Playback stays paused.
The chart remembers how far you had already looked. Unsaved predictions,
focus choices, marks and draft notes reset. Saved notebook entries remain
separate. Loading the page checks only in-memory availability. It reads
no tape and places no recovery data in browser storage or the URL.

Resume rechecks the original archive and tape. It cannot extend the
20-minute window or disclose the instrument. A different login, logout,
server restart, replacement drill or explicit identity reveal ends recovery.
A stale offer after another tab moves the chart requires a page refresh.
Restarting a known drill does not make it eligible for blind recovery.

The same-origin /api/history-blind POST endpoint accepts handles in JSON
bodies only. Handles expire after 20 minutes, on logout or server restart.
The server holds up to 512 active draws in memory, checks the approved
manifest and verifies the selected tape on each view and reveal. A changed
manifest invalidates active draws. There is no persistent drill identifier.

## Optional observed-volume view
Show observed volume beneath the price chart and in the interval table to
practice reading activity alongside direction. The bars align with already
revealed ten-minute windows; the scale is derived from those windows only.
Unknown and verified no-trade windows remain shaded, never filled with
invented volumes. The IEX-only split-adjusted source is not consolidated
market volume. Toggling volume is local presentation and does not fetch,
grade predictions, change the session, or write any account data.

Optional practice reference levels are selected from the open, high, low or close of already revealed observed ten-minute candles. Up to three dashed lines are displayed using the revealed price scale. Rewinding before the originating interval hides that line; restarting or switching sessions clears the annotations. These local notes do not generate trading signals, alter predictions, trigger network requests, change account state, or export prices.

The optional candle anatomy inspector measures one currently revealed observed candle at the displayed cent precision. It shows open/close, high/low, full range, body and wick sizes and their range shares, and open-to-close change. A zero displayed range has undefined shares. Unknown and no-trade intervals are never selectable. Rewinding before an explicitly chosen candle hides all its measurements until it is revealed again; restart resets the choice. No market request, export, prediction score, account change, or financial guidance is added.

## Measure a revealed move
Choose two currently observed candle closes, A before B, and see the signed close-to-close difference, percentage at displayed cent precision, exact elapsed minutes, the observed high/low and range from A through B, and explicit coverage counts. The chart marks both endpoints. Unknown and no-trade windows are never interpolated, and an incomplete range is labelled. Rewind before either selected endpoint hides the measurements and both markers until the relevant interval is revealed again. Restart or another session clears the picks. No future read, score, account write, export or trading advice is involved.

## Optional confidence before revealing
Choose low, medium, or high confidence after selecting a direction and before revealing the next interval. The choice is frozen with that first prediction and clears for the next guess. The recap groups counts by confidence (including untagged attempts), distinguishes unscored gaps, and the review shows the original label. The private text recap includes confidence counts only when used. Rewind/review cannot regrade or update confidence; restart/session changes reset it. Failed reads are not scored. Self-rated confidence is not a market signal or investment recommendation, and no prices or account records are included in the recap.

## Compare practice runs
Explicitly keep a completed prediction recap for comparison with another run,
including a different historical session or a restarted drill. Save again
to update that run rather than duplicate it. Up to twelve summaries, with
remove/clear controls and an optional text comparison download. Snapshots
contain only revealed instrument/date/source label, manual or blind mode,
direction and optional confidence counts; no raw prices, notes, account
records, stored predictions or tape IDs. The board lasts only in the mounted
historical-practice view; leaving or refreshing clears it. Blind sessions
must reveal their identity before keeping a run. Repeated practice on the
same session is not an independent sample or measure of trading skill.

## Guided blind observations

Select Start blind drill, then choose Trend or range, Volume or Volatility
before revealing the first interval. Volume opens the observed volume panel.
Reveal at least two observations, pause on an observed interval and choose
one unscored first impression. Look at another observed interval to revisit
that impression in your own words. Missing or no-trade intervals do not
advance the observation exercise. If the session ends early, the reflection
prompt acknowledges insufficient evidence. You can also reach the final
reflection without recording an impression or making a prediction.

This uses the same in-memory reflection as Practice recap. A prediction
recap download after identity reveal includes the objective, visible first
impression and your note. Unsaved observations stay in the current run.
Comparisons never include reflections. Restart clears your impression and
reflection and hides the identity again on the same, potentially familiar
session. New blind drill resets the focus and draws another session. Neither
action changes saved observations, trading state or source of prices.

## Private practice notebook

In a blind drill, choose an impression and reveal another observed interval.
Write your reflection, pause playback and reveal the instrument and date.
Select **Save observation** to keep one private copy for this run. A prediction
is optional. At the top of Historical practice, open **Practice notebook** to
review saved entries newest first. Remove asks for confirmation. To replace a
saved copy, remove it and save again before leaving the drill.

The notebook stores up to 100 entries per account, each containing a random
entry ID, UTC session date, objective, impression and up to 1,000 characters
of user text. The existing Academy account JSON has an optional observations
field. Old rows need no migration. Saving and removing use the Academy
transaction and authenticated owner, with a page scope check for changed
sessions. No separate identity, symbol, tape, prices or scores are stored.
Do not include sensitive details in free text. Entries are private application
data subject to the same database backup and retention as the Academy journal.

No notebook export, leaderboard, profile, trade or account balance integration.
The existing prediction recap can still download the current draft on request.
It does not read notebook entries. Saving is a personal journal action. The
browser requires a verified later observation. The server validates entry
shape without retrieving history or certifying performance. The notebook
requires the historical practice feature to be enabled.

## Notebook write consistency and rollback

A signed-in page carries the current owner's notebook revision. Each save or
removal requires the revision last seen on that page. A real change advances
the revision, including removal of the last entry. Old Academy rows start at
zero. On a conflict the server returns 409 and the browser never replays the
write automatically. Reopen the notebook, review the latest copy, then decide
whether to make a fresh edit. Academy writes also compare the entire saved
row to the snapshot they read so concurrent changes cannot be overwritten.

For disposable rehearsal, use Node 24, Python Playwright and Chromium with the
three extracted code kits. Run from the repository root with CHROMIUM set to
the local executable if needed.

```sh
python3 tests/notebook-roundtrip.py "$GUIDED_KIT" "$INITIAL_NOTEBOOK_KIT" "$FIXED_KIT"
```

The test pins each runtime manifest and checks every runtime file. It creates
a fresh temporary SQLite file, uses loopback only and never accepts an input
database. It runs 82a6a27, 26e51de, the revised build, 82a6a27 and the revised
build in sequence. The older guided runtime preserves unknown Academy fields
during ordinary journal and lesson edits. The notebook is unavailable there.
That earlier notebook test alone cannot qualify a chart-only fallback.
For rollback, use the pinned 457ac9a fallback (no resume) in ops/CHART-PREFLIGHT.md
after independent recovery and approval checks. Avoid 26e51de as a fallback because it
can write notes without advancing revisions. Stop the old writer before any
switch. Keep the database and new writes in place. Verify a fresh backup and
recovery path independently. Refresh open pages after switching versions.
