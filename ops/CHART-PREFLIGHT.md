# Read-only check before a chart-only archive copy

Use only on a trusted, quiescent staging host under the intended archive reader UID. Follow STAGE-HF.md for Linux, Python, Node, filesystem and private custody requirements. No Git, downloads, installs, database access, service inspection or activation. Use trusted code, PATH and UTC clock. Supply absolute paths to the **default** Charakk-Repeat-default.tar.gz, its assembled runtime directory, Charakk-Entry-default.tar.gz and its separate assembled fallback runtime directory, an unpacked private source catalog and an unused destination under a separate 0700 parent. No links, existing destination, partial stage or group/world writable runtime entries. The runtime may be owned by a separate trusted release user. The tool checks both pinned kits and both exact 18-file trees before and after archive verification and runs the unchanged archive verifier without a destination. It never stages files.

The runtime code is 1f77266e517ee0cce35b27202cda0b2f8190ca1c. The candidate kit SHA-256 is `213777b33e73116602988a5fda27baebe03c43dd546d418ed2bbf4f899336dfb`. The archive verifier uses the stage tool from a65c2773b5fdeee66f630f51df391d78ce0949e9 and the candidate chart reader. The older 3d5e6c1 kit is incompatible with this check. The sole fallback is 0d1aee48c547a9e4ee7a76cb506f1d63e5463bff. Its default kit SHA-256 is `c3e9fc87625771cb8ddccc68e6b70177a05e95f22598424d08054555024cf1cc`. It retains the separate exercise gate and IEX/HF notice. Exclude the full exercise bundle from both trees. The earlier 82a6a27 notebook rehearsal does not cover these controls. Keep both runtime trees separate from the archive destination.

Supply the archive manifest SHA-256 from independent custody. Discard earlier preflight plans and obtain independent recovery evidence bound to this exact pair.

## Rollback scope

The fallback retains the optional keptSessions field on Academy writes but has no repeat controls. Stop the writer before switching, preserve the current database including newer writes, keep exercise approval unset and refresh open pages. A stale repeat request must fail. Do not restore an earlier database over new writes. Reopening after the forward switch requires the original approved manifest and tape. If verification fails, leave chart access off pending review. The CLI does not switch releases or validate the installed environment.

## Evidence

Supply two dedicated UTF-8 JSON objects only, each at most 8192 bytes, 0400 or 0600 in an operator-owned 0700 directory. Never pass an environment file, credential, service configuration or database. Unknown and duplicate fields fail closed.

The chart plan must contain exactly the following strings. Substitute the absolute destination and independent digest. Use yes only after independent approval for this source, audience and use. Leave the exercise variable absent.

```json
{
  "revision": "1f77266e517ee0cce35b27202cda0b2f8190ca1c",
  "runtimeManifestSha256": "be8b91edf4020f4c4cf25a2ff175c6ac20068425c88ba184300022a02fec923a",
  "CHARAKK_HISTORICAL_CHART": "on",
  "CHARAKK_HISTORICAL_DISPLAY_APPROVED": "yes",
  "CHARAKK_HISTORICAL_SOURCE": "hf-iex-raw",
  "CHARAKK_HISTORICAL_DIR": "<destination>",
  "CHARAKK_HISTORICAL_MANIFEST_SHA256": "<archive manifest digest>"
}
```

An independent operator must supply a receipt bound to this exact plan and its SHA-256 digest through a trusted channel. Pass the independently retained **receipt** digest as the last argument. Do not generate evidence from the incoming files or treat matching hashes as proof of authority. The receipt must contain exactly these fields.

| Field | Required evidence |
|---|---|
| evidenceScope | String `independent-host-recovery` only after a real host recovery check. Never relabel a rehearsal. |
| planSha256 | SHA-256 of the exact plan bytes |
| backupSha256 | SHA-256 of the separately verified online SQLite backup |
| databaseBytes | Positive integer size of the source database at backup |
| backupUtc | Integer UTC Unix seconds at backup, no future time |
| quickCheck | String `ok` after SQLite quick_check |
| schemaMatch | Boolean true after comparison with the source schema |
| recoveryVerified | Boolean true after independent restoration and compatibility rehearsal |
| rollbackRevision | `0d1aee48c547a9e4ee7a76cb506f1d63e5463bff` |
| rollbackManifestSha256 | `af39a6e853927a1fd5006914f2d7f07ddce070fbff70e090921a6d524315908f` |

This candidate adds a conservative **one-hour maximum** for backup age, checked before and after verification. The receipt records operator attestations. This command cannot establish actual backup health or fallback suitability. Do not use that fallback without proving compatibility with the installed state and preserving new writes.

```sh
python3 -IB ops/chart-preflight.py "$KIT" "$RUNTIME" "$FALLBACK_KIT" "$FALLBACK_RUNTIME" "$SOURCE" "$DEST" "$MANIFEST_SHA256" "$PLAN" "$RECEIPT" "$RECEIPT_SHA256"
```

The destination filesystem must have available inodes for every copied file and one directory. Free bytes must cover all uncompressed tapes and the manifest rounded individually to filesystem blocks, one extra block per file plus one for the directory, and the existing release-runner reserve of 524288 KiB plus four times (floor(databaseBytes/1024) + 1) KiB. Reports are never copied. This estimate cannot reserve space, detect all quotas or prove filesystem support.

PASS covers only this proposed copy. Independently confirm provider rights, effective service settings including absence of the exercise flag, disk on all release volumes, release lock, approval, fresh backup, migration safety, compatible rollback and post-copy verification. Nothing here authorizes launch. No production state is consulted.

## Disposable tests only

Run the following with the two original default kits. The first test uses temporary mock receipts and exercises the CLI. The second requires Playwright and Chromium and runs fallback → candidate → fallback → candidate with one disposable database, fictional sessions and new notes. The third test exercises two isolated owners on a shared temporary SQLite file, including saved session references, concurrent requests, rollback edits, swapped logins and denial cases. None creates usable recovery evidence.

```sh
python3 -IB tests/chart-preflight.test.py "$KIT" "$FALLBACK_KIT"
python3 -IB tests/chart-rollback-browser.py "$KIT" "$FALLBACK_KIT"
python3 -IB tests/repeat-roundtrip.py "$KIT" "$FALLBACK_KIT"
```
