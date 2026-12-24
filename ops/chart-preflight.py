"""Offline read-only chart-only copy preflight. See CHART-PREFLIGHT.md."""
import os
from pathlib import Path
import runpy
import stat
import sys
import time

HERE = Path(__file__).resolve().parent
runtime = runpy.run_path(str(HERE / 'chart-runtime.py'))
archive = runpy.run_path(str(HERE / 'stage-hf-directory.py'))
digest = runtime['digest']
pin = archive['PIN'].fullmatch
RECEIPT_KEYS = {'planSha256', 'backupSha256', 'databaseBytes', 'backupUtc',
                'quickCheck', 'schemaMatch', 'recoveryVerified', 'rollbackRevision'}


def require(condition):
    if not condition:
        raise ValueError()


def document(path):
    archive['directory'](path.parent)
    s = path.lstat()
    require(stat.S_ISREG(s.st_mode) and s.st_uid == os.getuid() and s.st_nlink == 1
            and stat.S_IMODE(s.st_mode) in (0o400, 0o600) and 0 < s.st_size <= 8192)
    raw = archive['read'](path, archive['stamp'](s))
    return archive['parse'](raw), digest(raw)


def evidence(plan, receipt, now):
    require(set(receipt) == RECEIPT_KEYS and receipt['planSha256'] == plan
            and pin(receipt['backupSha256']) and type(receipt['databaseBytes']) is int
            and receipt['databaseBytes'] > 0 and type(receipt['backupUtc']) is int
            and 0 <= now - receipt['backupUtc'] <= 3600
            and receipt['quickCheck'] == 'ok' and receipt['schemaMatch'] is True
            and receipt['recoveryVerified'] is True
            and receipt['rollbackRevision'] == '82a6a27295e912eb80f5f0282321ea796779bafd')


def capacity(fs, files, db_bytes):
    # Keep the release-runner.sh reserve *after* the uncompressed copy.
    reserve = (524288 + 4 * (db_bytes // 1024 + 1)) * 1024
    block = max(fs.f_frsize, fs.f_bsize)
    require(block > 0 and fs.f_frsize > 0 and not fs.f_flag & os.ST_RDONLY)
    sizes = [s[2] for name, s in files.items() if name not in archive['REPORTS']]
    blocks = sum((size + block - 1) // block for size in sizes)
    # Directory entries, inode metadata and a private staging directory.
    required = reserve + (blocks + len(sizes) + 1) * block
    require(fs.f_bavail * fs.f_frsize >= required and fs.f_favail >= len(sizes) + 1)


def destination(path, source, manifest, files, db_bytes):
    identity = archive['directory'](path.parent)
    require(source not in path.parents and path.name not in ('', '..')
            and not os.path.lexists(path) and os.access(path.parent, os.W_OK | os.X_OK)
            and not os.path.lexists(path.with_name('.'+path.name+'.'+manifest+'.partial')))
    capacity(os.statvfs(path.parent), files, db_bytes)
    return identity[:2]


def check(kit, tree, source, target, manifest, plan, receipt, receipt_pin):
    require(all(p.is_absolute() and '..' not in p.parts
                for p in (kit, tree, source, target, plan, receipt)))
    require(tree not in target.parents and source not in target.parents)
    require(pin(manifest) and pin(receipt_pin))
    global phase
    phase = 'display plan'
    settings, fingerprint = document(plan)
    require(settings == {
        'revision': runtime['REVISION'], 'runtimeManifestSha256': runtime['MANIFEST'],
        'CHARAKK_HISTORICAL_CHART': 'on', 'CHARAKK_HISTORICAL_DISPLAY_APPROVED': 'yes',
        'CHARAKK_HISTORICAL_SOURCE': 'hf-iex-raw', 'CHARAKK_HISTORICAL_DIR': str(target),
        'CHARAKK_HISTORICAL_MANIFEST_SHA256': manifest,
    })
    phase = 'recovery receipt'
    record, proof = document(receipt)
    require(proof == receipt_pin)
    evidence(fingerprint, record, int(time.time()))
    phase = 'chart runtime'
    expected = runtime['load_kit'](kit)
    require('vm/dist/exercise-client.js' not in expected)
    runtime['verify'](tree, expected)
    phase = 'archive inventory'
    initial = archive['inventory'](source)
    phase = 'private destination and capacity'
    dest = destination(target, source, manifest, initial[1], record['databaseBytes'])
    phase = 'archive verification'
    archive['process'](source, manifest)  # No destination argument. Verify only.
    phase = 'final consistency, capacity and freshness'
    require(archive['inventory'](source) == initial)
    runtime['verify'](tree, expected)
    require(runtime['load_kit'](kit) == expected)
    require(document(plan)[1] == fingerprint and document(receipt)[1] == proof)
    require(destination(target, source, manifest, initial[1], record['databaseBytes']) == dest)
    evidence(fingerprint, record, int(time.time()))


if __name__ == '__main__':
    phase = 'arguments'
    try:
        kit, tree, source, target, manifest, plan, receipt, proof = sys.argv[1:]
        check(Path(kit), Path(tree), Path(source), Path(target), manifest,
              Path(plan), Path(receipt), proof)
    except Exception:
        sys.exit('REFUSED chart copy preflight at ' + phase + '.')
    print('PASS chart copy preflight only. No activation or launch approval.')
