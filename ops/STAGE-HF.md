# Offline historical catalog staging

Run under the intended reader UID with trusted Python 3.10+, Node 24 and a trusted PATH on Linux. Use a local filesystem supporting directory flock, O_TMPFILE, /proc/self/fd links and renameat2(RENAME_NOREPLACE). No npm install or service is needed. Unsupported operations fail closed.

Use an already unpacked, quiescent, operator-owned directory and a separate private output parent, both 0700. Use canonical absolute paths without symlinks, trusted ancestors and exclusive custody. No concurrent writers, mount changes or untrusted same-UID processes. The parent lock serializes cooperating stages. Keep paths and data outside repositories and shared storage. Use the independently retained manifest SHA-256, never a digest supplied by the incoming directory. A compressed tarball requires separate upstream custody and archive pin verification.

From the kit root, with SRC, PIN and DEST set privately to the local catalog directory, approved lowercase digest and unused directory path, respectively, run

```sh
python3 -IB ops/stage-hf-directory.py verify "$SRC" "$PIN"
python3 -IB ops/stage-hf-directory.py stage "$SRC" "$PIN" "$DEST"
python3 -IB ops/stage-hf-directory.py verify "$DEST" "$PIN"
```

The source must contain manifest.json and exactly its SHA-256 named JSON tapes, each 0400 or 0600 with one link. One optional import-report.json or merge-report.json is checked for matching source and manifest only. Retain that report separately. It is outside the pin and never copied. Limits are 54,900 sessions, 12 MB per manifest or report, 2 MB per tape and 2 GB total, decimal. The offline helper uses the unchanged VM chart reader with ephemeral validation options to check every full tape at step zero. No service flags, rights, identities or acceptance records are set.

On interruption, if DEST exists, verify it independently and stop. Never replace it. If absent and the private sibling .DESTNAME.PIN.partial exists from this exact attempt, inspect custody and run

```sh
python3 -IB ops/stage-hf-directory.py resume "$SRC" "$PIN" "$DEST"
python3 -IB ops/stage-hf-directory.py verify "$DEST" "$PIN"
```

Resume compares all existing files byte for byte with the pinned source before adding more. It saves writes, not validation reads. Bad or unfamiliar work directories require private quarantine and a fresh destination. No automatic cleanup or overwrite. A single no-replace rename publishes the complete directory. After power loss reverify before use. Filesystem metadata checks detect ordinary drift, not hostile privileged writers.

Only counts and status are printed. On refusal check custody, pins, size, space, lock contention, filesystem support and source consistency privately. No network, transfer, activation, server edits, approval or release rollback operations. Keep runtime staging, display permission, exercise permission, backup and compatible rollback gates separate.

Run synthetic QA with `python3 -IB tests/stage-hf-directory.test.py -v`.
