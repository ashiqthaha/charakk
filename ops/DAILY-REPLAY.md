# Local daily replay

Operators can validate a single instrument and preview simulated sessions from the repository root with Node.js 24.2+ and no dependencies.

```sh
node ops/daily-replay.mjs tests/fixtures/synthetic-daily.csv --through 2024-02-29
```

The synthetic example prints two sessions as JSON. Set the cutoff to 2024-03-01 to see the third. The command reads only a local file. It never updates learner accounts, rankings, missions or feeds.

For a daily refresh, keep a permitted copy outside Git, append completed sessions in date order, update the file's `asOf` date and rerun with an explicit inclusive cutoff. Commit only synthetic examples.

- Follow the fixture's exact unquoted CSV layout, at most 64 KiB and 1–366 sessions. Use a short source ID (1–48 ASCII letters, digits, dots, underscores or hyphens, starting alphanumeric) and an uppercase symbol (1–12 letters, digits, dots or hyphens, starting with a letter).
- Use YYYY-MM-DD dates. Sessions must be unique and increasing through `asOf`, which cannot exceed today UTC. The cutoff must fall between the first session and `asOf`. Gaps are allowed. Verify session completion and source accuracy yourself.
- Enter open, high, low and close as whole cents from 1 to 99999999 without leading zeros. Low and high must bracket both open and close.

All rows are validated before output. Errors go to stderr with exit code 1. The file date describes provenance. Only sessions through the cutoff appear in the simulation. No live quotes or automatic refresh.
