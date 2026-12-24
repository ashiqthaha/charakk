import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

tool = Path(__file__).resolve().parents[1] / 'ops/stage-hf-directory.py'
spec = importlib.util.spec_from_file_location('stage', tool)
stage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stage)


def put(path, obj):
    data = json.dumps(obj).encode()
    path.write_bytes(data)
    path.chmod(0o600)
    return hashlib.sha256(data).hexdigest()


class Archive(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.src = self.root / 'input'
        self.src.mkdir(mode=0o700)
        self.dest = self.root / 'ready'
        self.manifest = self.src / 'manifest.json'
        self.rows = []
        self.meta = dict(version=1, sourceId='hf-iex-raw')
        for i in range(3):
            start = 1735828200000 + 86400000*i
            row = dict(symbol='FAKE', issuerId='fixture.fake', exchange='XTEST', currency='USD',
                       openMs=start, closeMs=start+600000, availableMs=start+87000000)
            tape = dict(**self.meta, **row, verifiedEmptyMinutes=[], bars=[
                dict(startMs=start+j*60000, open=2, high=3, low=1, close=2, volume=1)
                for j in range(10)])
            tmpfile = self.src / 'test'
            digest = put(tmpfile, tape)
            self.tape = self.src / (digest+'.json')
            tmpfile.rename(self.tape)
            self.rows.append(dict(**row, sha256=digest))
        self.catalog = dict(**self.meta, sourceLabel='Synthetic', attribution='Fixture only',
                            minDelayMs=86400000, sessions=self.rows)
        self.pin = put(self.manifest, self.catalog)
        self.work = self.root / ('.ready.'+self.pin+'.partial')

    def cli(self, mode, success=True, pin=None):
        cmd = [sys.executable, '-B', tool, mode, self.src, pin or self.pin]
        if mode != 'verify':
            cmd.append(self.dest)
        r = subprocess.run(cmd, capture_output=True)
        self.assertEqual(r.returncode == 0, success)
        if success:
            return json.loads(r.stdout)
        self.assertEqual(r.stdout, b'')
        self.assertEqual(r.stderr, b'Archive refused. Check pins, inventory, private paths, reader validation and stage state.\n')

    def test_read_only_and_exact_publish(self):
        put(self.src / 'merge-report.json', dict(sourceId='hf-iex-raw', manifestSha256=self.pin))
        before = stage.inventory(self.src)
        self.assertEqual(self.cli('verify')['sessions'], 3)
        self.assertEqual(list(self.root.iterdir()), [self.src])
        self.assertEqual(self.cli('stage')['activation'], 'off')
        self.assertEqual(stage.inventory(self.src), before)
        self.assertEqual(set(stage.inventory(self.dest)[1]), set(before[1])-{'merge-report.json'})
        for file in self.dest.iterdir():
            self.assertEqual(file.read_bytes(), (self.src/file.name).read_bytes())
            self.assertEqual(file.stat().st_mode & 0o777, 0o600)
        self.cli('stage', False)

    def test_interrupt_then_resume(self):
        real = stage.add
        def stop(fd, name, data):
            real(fd, name, data)
            raise InterruptedError()
        with patch.object(stage, 'add', stop), self.assertRaises(InterruptedError):
            stage.process(self.src, self.pin, self.dest)
        self.assertFalse(self.dest.exists())
        saved, = self.work.iterdir()
        inode = saved.stat().st_ino
        self.cli('stage', False)
        self.assertEqual(self.cli('resume')['reusedFiles'], 1)
        self.assertEqual((self.dest/saved.name).stat().st_ino, inode)
        self.assertFalse(self.work.exists())

    def test_unlinked_write_then_corrupt_resume(self):
        with patch.object(os, 'link', side_effect=InterruptedError()), self.assertRaises(InterruptedError):
            stage.process(self.src, self.pin, self.dest)
        self.assertEqual(list(self.work.iterdir()), [])
        bad = self.work / self.tape.name
        bad.symlink_to(self.tape)
        self.cli('resume', False)
        bad.unlink()
        put(bad, {})
        before = stage.inventory(self.work)
        self.cli('resume', False)
        self.assertEqual(stage.inventory(self.work), before)
        self.assertFalse(self.dest.exists())

    def test_source_change(self):
        real = stage.validate
        def change(path, pin):
            real(path, pin)
            self.tape.write_bytes(b'changed')
        with patch.object(stage, 'validate', change), self.assertRaises(ValueError):
            stage.process(self.src, self.pin, self.dest)
        self.assertFalse(self.dest.exists())
        self.cli('resume', False)

    def test_destination_race(self):
        real = stage.publish
        def competing(parent, work, target):
            target.mkdir()
            self.inode = target.stat().st_ino
            real(parent, work, target)
        with patch.object(stage, 'publish', competing), self.assertRaises(FileExistsError):
            stage.process(self.src, self.pin, self.dest)
        self.assertEqual(self.dest.stat().st_ino, self.inode)
        self.assertEqual(list(self.dest.iterdir()), [])

    def test_inventory(self):
        self.cli('stage', False, 'a'*64)
        extra = self.src / ('b'*64+'.json')
        put(extra, {})
        self.cli('stage', False)
        extra.unlink()
        self.tape.chmod(0o644)
        self.cli('stage', False)
        self.tape.chmod(0o600)
        other = self.root / 'other'
        self.tape.rename(other)
        self.cli('stage', False)
        self.tape.symlink_to(other)
        self.cli('stage', False)
        self.tape.unlink()
        os.link(other, self.tape)
        self.cli('stage', False)
        other.unlink()
        put(self.tape, {})
        self.cli('stage', False)
        self.assertFalse(self.dest.exists())

    def test_reader_and_manifest(self):
        for key, value in [('issuerId','other'), ('symbol','OTHER'), ('openMs',0),
                           ('sha256','../other'), ('sha256',self.rows[1]['sha256'])]:
            row = self.rows[0]
            old = row[key]
            row[key] = value
            self.cli('stage', False, put(self.manifest, self.catalog))
            row[key] = old
        self.catalog['sourceId'] = 'other'
        self.cli('stage', False, put(self.manifest, self.catalog))
        self.assertFalse(self.dest.exists())

    def test_repinned_inconsistent_tape(self):
        tape = json.loads(self.tape.read_bytes())
        tape['bars'][0]['high'] = 1
        digest = put(self.tape, tape)
        self.tape.rename(self.src / (digest+'.json'))
        self.rows[-1]['sha256'] = digest
        self.cli('stage', False, put(self.manifest, self.catalog))
        self.assertFalse(self.dest.exists())

    def test_report_and_stage_inventory(self):
        report = self.src / 'import-report.json'
        put(report, dict(sourceId='hf-iex-raw', manifestSha256='b'*64))
        self.cli('stage', False)
        report.unlink()
        self.work.mkdir(mode=0o700)
        put(self.work / ('a'*64+'.json'), {})
        self.cli('resume', False)
        self.assertFalse(self.dest.exists())

    def test_paths(self):
        self.dest.symlink_to(self.root / 'missing')
        self.cli('stage', False)
        self.dest.unlink()
        self.dest = self.src / 'inside'
        self.cli('stage', False)
        alias = self.root / 'alias'
        alias.symlink_to(self.src)
        self.src = alias
        self.cli('verify', False)


if __name__ == '__main__':
    unittest.main()
