# Historical dates runtime staging

This manual, offline tool accepts only the independently reviewed code kit for
`3d5e6c1680748488f8fc298ae5b85b2b84aacfa2`. The staging tool has its own
revision. No build, Git, provider, database, release runner or service access is
needed. Verify the tool revision independently before use.

- Input file `Charakk-Historical-Dates-3d5e6c1-verified-release-kit.tar.gz`
- Kit SHA-256 `4e7af945c203c501bdf0a929b8ef1bf91f106154eda797bf9482e96c1f9a45a7`
- Embedded runtime-manifest.json SHA-256 `e179e3f3dd4945b7e069509696028c25d34c701d1dea7c3c01b2afbfeb6e8b23`

Use unprivileged Linux with Python 3.10+ and libc renameat2 with RENAME_NOREPLACE.
Work in a trusted private scratch directory outside all service trees. Use a
regular single-link kit file and a fresh destination under an existing parent.
No symlink components or `..` are allowed. Keep input and parent directories
under exclusive operator control throughout. Paths are checked for static
links and the final rename refuses collisions. Concurrent changes to ancestor
directories are outside this trust model.

From the tool directory containing ops and tests, set KIT to the absolute
kit path and DEST to the absolute new scratch directory name. Run separately.

```sh
python3 -I ops/stage-runtime.py stage "${KIT:?}" "${DEST:?}"
python3 -I ops/stage-runtime.py verify "${KIT:?}" "${DEST:?}"
```

The tool checks the entire kit before parsing and reads only the pinned
manifest and its 18 runtime files into memory. It writes fresh files into a
private sibling, checks the complete tree and publishes the directory in one
no-replace rename. An existing destination is always refused for stage.
Verify checks bytes and inventory in place without writing. Any failure exits
nonzero. Interrupted work may leave a private temporary sibling. Never promote
a temporary tree. The staged root remains private (0700).

The inventory includes vm/history-chart.mjs, vm/delayed-session-tape.mjs and
vm/intraday-market.mjs. The old 15-file runner cannot assemble this revision.
Do not invoke it for this kit. A future kit requires separate review and pins.

## Disposable checks

Run the staging regression with the original kit. Optional browser checks
require Node 24, Python Playwright and Chromium already installed. Set CHROMIUM
to its absolute executable path. Use an isolated scratch stage only.

```sh
set -eu
python3 -IB tests/stage-runtime.py "${KIT:?}"
src=$PWD
(
  cd "${DEST:?}"
  unset HISTORY_TEST_DIR CAPTURES
  export CHROMIUM="${CHROMIUM:?}"
  python3 "$src/tests/history-reference-browser.py"
  python3 "$src/tests/history-comparison-browser.py"
)
python3 -I ops/stage-runtime.py verify "$KIT" "$DEST"
```

## Stop after verification

Staging grants no release approval. Preserve the existing authorization, lock,
exact live revision, lineage, health, capacity, schema and migration gates.
Before any separately authorized switch require a verified fresh online SQLite
backup with quick-check and schema comparison, tested recovery, the exact
previous compatible reader and a tested rollback against current state.
Check Arena reader compatibility and private archive display entitlement
separately. Keep the archive outside the runtime. Preserve existing private
access and paper-only checks. If compatibility or recovery is uncertain, stop.
Rollback must retain new writes. Never restore a stale snapshot over them.
