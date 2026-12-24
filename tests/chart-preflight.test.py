"""Optional CLI arguments are the two pinned chart-only kits, candidate then fallback."""
import hashlib
import io
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tarfile
import time
import unittest
from types import SimpleNamespace
from unittest.mock import patch

here = Path(__file__).resolve().parent
base = runpy.run_path(str(here / 'stage-hf-directory.test.py'))
script = here.parent / 'ops/chart-preflight.py'
pre = runpy.run_path(str(script))
runtime = pre['runtime']
put = base['put']
real = len(sys.argv) == 3 and not sys.argv[1].startswith('-')
if real:
    entry_kit, rollback_kit = map(Path,sys.argv[1:])
    del sys.argv[1:]


def snapshot(root):
    def info(file):
        s = file.stat()
        return s.st_ino, s.st_mtime_ns, s.st_ctime_ns, s.st_size
    return {f: info(f) for f in [root, *root.rglob('*')]}


class Preflight(unittest.TestCase):
    def setUp(self):
        base['Archive'].setUp(self)
        self.tree = self.root / 'runtime'
        self.fallback = self.root / 'rollback'
        if real:
            self.kit, self.oldkit = entry_kit, rollback_kit
            files = runtime['load_kit'](self.kit)
            old = runtime['load_kit'](self.oldkit, rollback=True)
        else:
            # Only in the test process. Never inject test pins into the CLI.
            self.kit = self.root / 'kit'
            files = {k: bytes([i]) for i,k in enumerate(sorted(runtime['INVENTORY']))}
            files['vm/server.mjs'] = b'fixture'
            manifest = json.dumps({k: runtime['digest'](v) for k,v in files.items()}).encode()
            with tarfile.open(self.kit, 'w:gz') as tar:
                for folder in ['./runtime', './runtime/lib', './runtime/vm', './runtime/vm/dist']:
                    entry = tarfile.TarInfo(folder)
                    entry.type = tarfile.DIRTYPE
                    tar.addfile(entry)
                for k,v in [('./runtime-manifest.json',manifest), *[('./runtime/'+k,v) for k,v in files.items()]]:
                    entry = tarfile.TarInfo(k)
                    entry.size = len(v)
                    tar.addfile(entry,io.BytesIO(v))
            self.oldkit = self.kit
            old = files
            pins = patch.dict(runtime['load_kit'].__globals__, KIT=runtime['digest'](self.kit.read_bytes()),
                              MANIFEST=runtime['digest'](manifest),
                              ROLLBACK_KIT=runtime['digest'](self.kit.read_bytes()),
                              ROLLBACK_MANIFEST=runtime['digest'](manifest))
            pins.start()
            self.addCleanup(pins.stop)
        for k,v in files.items():
            file = self.tree / k
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(v)
        self.file = file
        for k,v in old.items():
            file = self.fallback / k
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(v)
        self.plan = self.root / 'plan'
        self.receipt = self.root / 'receipt'
        self.settings = dict(revision=runtime['REVISION'],runtimeManifestSha256=runtime['MANIFEST'],
            CHARAKK_HISTORICAL_CHART='on',CHARAKK_HISTORICAL_DISPLAY_APPROVED='yes',
            CHARAKK_HISTORICAL_SOURCE='hf-iex-raw',CHARAKK_HISTORICAL_DIR=str(self.dest),
            CHARAKK_HISTORICAL_MANIFEST_SHA256=self.pin)
        # Disposable stand-in for the operator input contract. Never export this receipt.
        self.record = dict(evidenceScope='independent-host-recovery',backupUtc=int(time.time()),databaseBytes=20000,quickCheck='ok',
            schemaMatch=True,recoveryVerified=True,volatileDrillsCleared=True,workerRetirementVerified=True,rollbackChart="off",rollbackRevision=runtime['ROLLBACK_REVISION'],
            rollbackManifestSha256=runtime['ROLLBACK_MANIFEST'],
            backupSha256=hashlib.sha256(b'fixture').hexdigest())
        self.bind()

    def bind(self):
        self.record['planSha256'] = put(self.plan,self.settings)
        self.proof = put(self.receipt,self.record)

    def run_check(self, ok=False):
        before = snapshot(self.root)
        args = [self.kit,self.tree,self.oldkit,self.fallback,self.src,self.dest,self.pin,self.plan,self.receipt,self.proof]
        if ok:
            pre['check'](*args)
        else:
            with self.assertRaises((ValueError,OSError)):
                pre['check'](*args)
        if real:
            r = subprocess.run([sys.executable,'-IB',script,*args],capture_output=True,
                               env=dict(PATH=os.environ['PATH'],CHARAKK_HISTORICAL_DISPLAY_APPROVED='yes',
                                        PRIVATE_SENTINEL='do-not-log'))
            self.assertEqual(r.returncode,0 if ok else 1,r.stderr)
            self.assertNotIn(b'do-not-log',r.stdout+r.stderr)
            if not ok:
                self.assertEqual(r.stdout,b'')
                self.assertRegex(r.stderr,rb'^REFUSED chart copy preflight at [a-z ,]+\.\n$')
        self.assertEqual(before,snapshot(self.root))

    def test_read_only(self):
        self.run_check(True)

    def test_exact_plan(self):
        for key,val in [('revision',runtime['ROLLBACK_REVISION']),('revision','other'),('runtimeManifestSha256','0'*64),
                        ('CHARAKK_HISTORICAL_CHART','off'),('CHARAKK_HISTORICAL_SOURCE','other'),
                        ('CHARAKK_HISTORICAL_MANIFEST_SHA256','f'*64),('CHARAKK_HISTORICAL_DIR','elsewhere'),
                        ('CHARAKK_HISTORICAL_DISPLAY_APPROVED','true'),
                        ('CHARAKK_HISTORICAL_EXERCISE_APPROVED','no'),
                        ('CHARAKK_HISTORICAL_EXERCISE_APPROVED','yes')]:
            with patch.dict(self.settings,{key:val}):
                self.bind()
                self.run_check()
        del self.settings['CHARAKK_HISTORICAL_DISPLAY_APPROVED']
        self.bind()
        self.run_check()

    def test_pinned_fallback_requires_explicit_chart_state(self):
        self.record['rollbackChart'] = 'on'
        self.bind()
        self.run_check(True)
        with patch.dict(self.record,rollbackRevision='1f77266e517ee0cce35b27202cda0b2f8190ca1c'):
            self.bind()
            self.run_check()
        self.record['rollbackChart'] = 'unknown'
        self.bind()
        self.run_check()
        del self.record['rollbackChart']
        self.bind()
        self.run_check()

    def test_evidence(self):
        for k,v in [('workerRetirementVerified',False),('workerRetirementVerified',1),
                    ('rollbackRevision','457ac9a006af5eaf6f555d32bb24ff78c42c7ea0'),
                    ('volatileDrillsCleared',False),('volatileDrillsCleared',1),
                    ('rollbackRevision','1f77266e517ee0cce35b27202cda0b2f8190ca1c'),
                    ('evidenceScope','synthetic'),('quickCheck','bad'),('schemaMatch',False),('recoveryVerified',False),
                    ('backupUtc',int(time.time())-3601),('backupUtc',int(time.time())+300),
                    ('backupSha256',''),('rollbackRevision','82a6a27295e912eb80f5f0282321ea796779bafd'),
                    ('rollbackRevision','0d1aee48c547a9e4ee7a76cb506f1d63e5463bff'),
                    ('rollbackRevision','de28714a726b43caa7eac071fc37b5c9e7a73cd5'),
                    ('rollbackManifestSha256',runtime['MANIFEST']),('databaseBytes',10**16)]:
            with patch.dict(self.record,{k:v}):
                self.bind()
                self.run_check()
        self.record['planSha256'] = 'f'*64
        self.proof = put(self.receipt,self.record)
        self.run_check()
        self.bind()
        self.proof = '0'*64
        self.run_check()
        self.receipt.unlink()
        self.run_check()

    def test_rollback_assets(self):
        if real:
            with patch.object(self,'oldkit',self.kit):
                self.run_check()
            with patch.object(self,'fallback',self.tree):
                self.run_check()
        asset = self.fallback / 'vm/dist/exercise-client.js'
        asset.write_bytes(b'wallet')
        self.run_check()
        asset.unlink()
        server = self.fallback / 'vm/server.mjs'
        server.write_bytes(b'changed')
        self.run_check()
        server.unlink()
        self.run_check()

    def test_exact_worker_inventory(self):
        # Same file count, wrong module path on either side must fail.
        for tree in (self.tree,self.fallback):
            module = tree / 'vm/history-chart.mjs'
            renamed = module.with_name('worker.mjs')
            module.rename(renamed)
            self.run_check()
            renamed.rename(module)

    def test_extra_asset_and_drift(self):
        asset = self.tree / 'vm/dist/exercise-client.js'
        asset.write_bytes(b'no')
        self.run_check()
        asset.unlink()
        self.file.write_bytes(b'drift')
        self.run_check()

    def test_overlapping_destination(self):
        self.tree.chmod(0o700)
        self.dest = self.tree / 'archive'
        self.settings['CHARAKK_HISTORICAL_DIR'] = str(self.dest)
        self.bind()
        self.run_check()

    def test_private_inputs(self):
        for path in [self.src,self.receipt,self.plan,self.tape]:
            mode = path.stat().st_mode
            path.chmod(0o755)
            self.run_check()
            path.chmod(mode)
        self.dest.mkdir()
        self.run_check()
        self.dest.rmdir()
        put(self.tape, {})
        self.run_check()

    def test_capacity_boundary(self):
        fs = SimpleNamespace(f_bsize=4096,f_frsize=4096,f_bavail=131072+1+9,f_favail=5,f_flag=0)
        files = pre['archive']['inventory'](self.src)[1]
        pre['capacity'](fs,files,1)
        for key,val in [('f_bavail',fs.f_bavail-1),('f_favail',4),('f_flag',os.ST_RDONLY)]:
            with patch.object(fs,key,val), self.assertRaises(ValueError):
                pre['capacity'](fs,files,1)


if __name__ == '__main__':
    unittest.main()
