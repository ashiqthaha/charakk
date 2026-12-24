# Read-only check before a chart-only archive copy

Use only on a trusted, quiescent staging host under the intended archive reader UID. Follow STAGE-HF.md for Linux, Python, Node, filesystem and private custody requirements. No Git, downloads, installs, database access, service inspection or activation. Use trusted code, PATH and UTC clock. Supply absolute paths to the **default** Charakk-Async-default.tar.gz, its assembled runtime directory, Charakk-Resume-default.tar.gz and its separate assembled fallback runtime directory, an unpacked private source catalog and an unused destination under a separate 0700 parent. No links, existing destination, partial stage or group/world writable runtime entries. The runtime may be owned by a separate trusted release user. The tool checks both pinned kits and both exact 18-file trees before and after archive verification and runs the unchanged archive verifier without a destination. It never stages files.

The runtime code is 62c433c999939e3a6377ef9a920d60010275c192. The candidate kit SHA-256 is `d78c7ecb73a01b61281b96f2d41d8288c648e70e0aa8521b2a266ae25ce0fd80`. The archive verifier uses the stage tool from a65c2773b5fdeee66f630f51df391d78ce0949e9 and the candidate chart reader. The older 3d5e6c1 kit is incompatible with this check. The sole fallback is 6992ba0edfd0e19b21429731a270f3548c85b31f. Its default kit SHA-256 is `20b173a8340808e6147f49b6acfe4a954a28225d27db9498db1a4fe6ab357fe7`. It retains the separate exercise gate and IEX/HF notice. Exclude the full exercise bundle from both trees. The earlier 82a6a27 notebook rehearsal does not cover these controls. Keep both runtime trees separate from the archive destination.

Supply the archive manifest SHA-256 from independent custody. Discard earlier preflight plans and obtain independent recovery evidence bound to this exact pair.

## Rollback scope

The pinned fallback 6992ba0 preserves concealment, repeat practice and resume within a single process. Its manifest verification is synchronous. Treat every switch as a cold process start. Stop the old writer, preserve the current database and its newer writes, and refresh open pages. Never restore an older database over new writes. Leave exercise approval unset on both builds. Keep charts off if display approval, manifest, scope or verification is uncertain. An on-state fallback requires the same independently approved source, audience, manifest and chart-only settings as the candidate.

Verify on a disposable copy with two accounts before supplying evidence. With chart access on, old tokens and resume tickets must return 409 after switching either way and after restarting. A fresh blind drill must start empty with no identity, prices or dates. A known repeat opens at zero. On both builds, verify a fresh same-login resume restores the prior prefix without extension. In chart-off recovery verify signed-in historical requests return 404 and notebook writes return 403. The CLI only checks files and attestations. It cannot inspect service settings, restart processes or authorize activation.

The candidate worker runs in the same Node process from vm/history-chart.mjs. Both manifests contain the exact 18 names enumerated in chart-runtime.py. There is no separate worker service or additional asset. Before switching, quiesce ingress and drain admitted work under the existing release lock. SIGTERM stops new connections and lets admitted requests finish, including valid writes. It does not cancel a request already being verified. Confirm the old PID and its threads are gone before starting any replacement. If retirement cannot be verified, halt the switch. Verify a fresh consistent backup and preserve any writes through the drain. No queue or ticket is persisted.

**Earlier emergency fallback** 1f77266e517ee0cce35b27202cda0b2f8190ca1c remains chart-off only. Its older UI exposes selection metadata and its keep handler predates token checks. It is deliberately refused by this pair's preflight. Retain the prior 587ccdd1cb86cfeb84890941c63abeae38cbab3d recovery procedure separately. Never reuse its receipts for this pair or jump directly to that older version based on this rehearsal.

## Evidence

Supply two dedicated UTF-8 JSON objects only, each at most 8192 bytes, 0400 or 0600 in an operator-owned 0700 directory. Never pass an environment file, credential, service configuration or database. Unknown and duplicate fields fail closed.

The chart plan must contain exactly the following strings. Substitute the absolute destination and independent digest. Use yes only after independent approval for this source, audience and use. Leave the exercise variable absent.

```json
{
  "revision": "62c433c999939e3a6377ef9a920d60010275c192",
  "runtimeManifestSha256": "1e10e6f2bf2efc65a23c6bfdbf21884448ca3875352447d05c5b164083afc8d2",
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
| rollbackChart | String `off` or `on` for the independently rehearsed 6992ba0 settings only |
| volatileDrillsCleared | Boolean true after independently checking stale drill and resume rejection across restart and both switches |
| workerRetirementVerified | Boolean true only after independent checks of queue retirement, old process exit and stale request refusal |
| rollbackRevision | `6992ba0edfd0e19b21429731a270f3548c85b31f` |
| rollbackManifestSha256 | `1b94b7fca8c0e4ed64ef7b935448d78425f147e6d0cb80a504697f1055bb8d42` |

This candidate adds a conservative **one-hour maximum** for backup age, checked before and after verification. The receipt records operator attestations. This command cannot establish actual backup health or fallback suitability. Do not use that fallback without proving compatibility with the installed state and preserving new writes.

```sh
python3 -IB ops/chart-preflight.py "$KIT" "$RUNTIME" "$FALLBACK_KIT" "$FALLBACK_RUNTIME" "$SOURCE" "$DEST" "$MANIFEST_SHA256" "$PLAN" "$RECEIPT" "$RECEIPT_SHA256"
```

The destination filesystem must have available inodes for every copied file and one directory. Free bytes must cover all uncompressed tapes and the manifest rounded individually to filesystem blocks, one extra block per file plus one for the directory, and the existing release-runner reserve of 524288 KiB plus four times (floor(databaseBytes/1024) + 1) KiB. Reports are never copied. This estimate cannot reserve space, detect all quotas or prove filesystem support.

PASS covers only this proposed copy. Independently confirm provider rights, effective service settings including absence of the exercise flag, disk on all release volumes, release lock, approval, fresh backup, migration safety, compatible rollback and post-copy verification. Nothing here authorizes launch. No production state is consulted.

## Disposable tests only

Run the following with the two original default kits. The first test uses temporary mock receipts and exercises the CLI. The second requires Playwright and Chromium and runs fallback → candidate → fallback → candidate with one disposable database, fictional sessions and new notes. The third test exercises two isolated owners on a shared temporary SQLite file, including saved session references, concurrent requests, rollback edits, swapped logins and denial cases. None creates usable recovery evidence.

The Linux-only round trip first exercises the unmodified packages without instrumentation. It then loads tests/worker-retirement-probe.mjs only into disposable children. The probe pauses a real read and counts submissions without substituting data or verification decisions. It tests abrupt process loss, SIGTERM during manifest mutation, in-process drift and logout with queued work. Do not load the probe into a service or use the test interruptions as operator steps.

```sh
python3 -IB tests/chart-preflight.test.py "$KIT" "$FALLBACK_KIT"
python3 -IB tests/chart-rollback-browser.py "$KIT" "$FALLBACK_KIT"
python3 -IB tests/repeat-roundtrip.py "$KIT" "$FALLBACK_KIT"
```

## Candidate package integrity

The separate rehearsal kit contains detached Ed25519 signatures for the original compressed candidate and the synthetic rehearsal receipt. The earlier fallback signature is preserved. Verify these fingerprints from an independently trusted copy of this source. These one-time artifact keys carry no operator authority. Never install them as approvers. No tag, recovery attestation or activation is signed.

```sh
set -eu
echo 'a33178218cddcb628e84da18e1dda22d81d2d3f4e9b7b318dd660422c86d1dfe  artifact-public.pem' | sha256sum -c -
echo 'cfd16a1622f0f4f549ed9dd18685693e7e860a8fd4c43e7f5ab41821360113e6  fallback-public.pem' | sha256sum -c -
echo '7f67519482d159df81bae2187d3eee17eb829056f9b8dc23dc9e8da89e390635  receipt.sha256' | sha256sum -c -
for item in Charakk-Async-default.tar.gz receipt.sha256; do
  openssl pkeyutl -verify -pubin -inkey artifact-public.pem -rawin -in "$item" -sigfile "$item.sig"
done
openssl pkeyutl -verify -pubin -inkey fallback-public.pem -rawin -in Charakk-Resume-default.tar.gz -sigfile Charakk-Resume-default.tar.gz.sig
sha256sum -c receipt.sha256
```
