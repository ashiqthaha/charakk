# Read-only check before a chart-only archive copy

Use only on a trusted, quiescent staging host under the intended archive reader UID. Follow STAGE-HF.md for Linux, Python, Node, filesystem and private custody requirements. No Git, downloads, installs, database access, service inspection or activation. Use trusted code, PATH and UTC clock. Supply absolute paths to the **default** Charakk-Resume-default.tar.gz, its assembled runtime directory, Charakk-Blind-default.tar.gz and its separate assembled fallback runtime directory, an unpacked private source catalog and an unused destination under a separate 0700 parent. No links, existing destination, partial stage or group/world writable runtime entries. The runtime may be owned by a separate trusted release user. The tool checks both pinned kits and both exact 18-file trees before and after archive verification and runs the unchanged archive verifier without a destination. It never stages files.

The runtime code is 6992ba0edfd0e19b21429731a270f3548c85b31f. The candidate kit SHA-256 is `20b173a8340808e6147f49b6acfe4a954a28225d27db9498db1a4fe6ab357fe7`. The archive verifier uses the stage tool from a65c2773b5fdeee66f630f51df391d78ce0949e9 and the candidate chart reader. The older 3d5e6c1 kit is incompatible with this check. The sole fallback is 457ac9a006af5eaf6f555d32bb24ff78c42c7ea0. Its default kit SHA-256 is `92021337632f02d9db8a32d1f8432af95410f6a4838d05f05d680531c397de18`. It retains the separate exercise gate and IEX/HF notice. Exclude the full exercise bundle from both trees. The earlier 82a6a27 notebook rehearsal does not cover these controls. Keep both runtime trees separate from the archive destination.

Supply the archive manifest SHA-256 from independent custody. Discard earlier preflight plans and obtain independent recovery evidence bound to this exact pair.

## Rollback scope

The pinned fallback 457ac9a preserves concealed drills and identified repeats but cannot resume. Treat every switch as a cold process start. Stop the old writer, preserve the current database and its newer writes, and refresh open pages. Never restore an older database over new writes. Leave exercise approval unset on both builds. Keep charts off if display approval, manifest, scope or verification is uncertain. An on-state fallback requires the same independently approved source, audience, manifest and chart-only settings as the candidate.

Verify on a disposable copy with two accounts before supplying evidence. With chart access on, old tokens and resume tickets must return 409 after switching either way and after restarting. A fresh blind drill must start empty with no identity, prices or dates. A known repeat opens at zero. On the candidate only, verify a fresh same-login resume restores the prior prefix without extension. In chart-off recovery verify signed-in historical requests return 404 and notebook writes return 403. The CLI only checks files and attestations. It cannot inspect service settings, restart processes or authorize activation.

**Earlier emergency fallback** 1f77266e517ee0cce35b27202cda0b2f8190ca1c remains chart-off only. Its older UI exposes selection metadata and its keep handler predates token checks. It is deliberately refused by this pair's preflight. Retain the prior 587ccdd1cb86cfeb84890941c63abeae38cbab3d recovery procedure separately. Never reuse its receipts for this pair or jump directly to that older version based on this rehearsal.

## Evidence

Supply two dedicated UTF-8 JSON objects only, each at most 8192 bytes, 0400 or 0600 in an operator-owned 0700 directory. Never pass an environment file, credential, service configuration or database. Unknown and duplicate fields fail closed.

The chart plan must contain exactly the following strings. Substitute the absolute destination and independent digest. Use yes only after independent approval for this source, audience and use. Leave the exercise variable absent.

```json
{
  "revision": "6992ba0edfd0e19b21429731a270f3548c85b31f",
  "runtimeManifestSha256": "1b94b7fca8c0e4ed64ef7b935448d78425f147e6d0cb80a504697f1055bb8d42",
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
| rollbackChart | String `off` or `on` for the independently rehearsed 457ac9a settings only |
| volatileDrillsCleared | Boolean true after independently checking stale drill and resume rejection across restart and both switches |
| rollbackRevision | `457ac9a006af5eaf6f555d32bb24ff78c42c7ea0` |
| rollbackManifestSha256 | `89cd1184da668efd20dd9130bf311c8ba7634a420fffd11c9b4c6e676b2fe890` |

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

## Candidate package integrity

The separate rehearsal kit includes an Ed25519 detached signature over the exact compressed resume archive. Verify the public PEM file against this independently retained source revision before checking the signature. This one-time artifact key is unrelated to the operator approval key. Never install it as an approver. No release tag or deployment approval is signed.

```sh
echo 'cfd16a1622f0f4f549ed9dd18685693e7e860a8fd4c43e7f5ab41821360113e6  artifact-public.pem' | sha256sum -c - &&
openssl pkeyutl -verify -pubin -inkey artifact-public.pem -rawin -in Charakk-Resume-default.tar.gz -sigfile Charakk-Resume-default.tar.gz.sig
```
