"""Run with python3 -I tests/stage-runtime.py VERIFIED_KIT."""
import importlib.util
import io
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import patch

script = Path(__file__).resolve().parents[1] / 'ops/stage-runtime.py'
spec = importlib.util.spec_from_file_location('stage_runtime', script)
app = importlib.util.module_from_spec(spec)
spec.loader.exec_module(app)
kit = Path(sys.argv.pop(1)).absolute()
files = app.load_kit(kit)


class StageTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.dest = self.root / 'candidate'

    def run_cli(self, mode, ok, source=kit, dest=None):
        result = subprocess.run([sys.executable, '-I', script, mode, source, dest or self.dest],
                                capture_output=True, text=True, env={}, timeout=10)
        self.assertEqual(result.returncode, 0 if ok else 1, result.stderr)
        self.assertIn('18 files' if ok else 'Refused:', result.stdout + result.stderr)

    def test_round_trip_and_no_overwrite(self):
        self.run_cli('stage', True)
        self.run_cli('verify', True)
        self.run_cli('stage', False)
        self.run_cli('verify', True)
        empty = self.root / 'empty'
        empty.mkdir()
        self.run_cli('stage', False, dest=empty)
        self.assertEqual(list(empty.iterdir()), [])

    def test_kit_drift_and_symlinks(self):
        bad = self.root / 'bad'
        bad.write_bytes(kit.read_bytes()[:-1])
        self.run_cli('stage', False, bad)
        link = self.root / 'link'
        link.symlink_to(kit)
        self.run_cli('stage', False, link)
        alias = self.root / 'alias'
        alias.symlink_to(self.root)
        self.run_cli('stage', False, dest=alias / 'candidate')
        self.dest.symlink_to(self.root / 'absent')
        self.run_cli('stage', False)
        self.assertTrue(self.dest.is_symlink())
        self.assertFalse(self.dest.exists())

    def test_manifest_inventory_and_member_drift(self):
        # Exercise the inner checks independently of the outer archive pin.
        with tarfile.open(kit) as archive:
            entries = archive.getmembers()
            for name in ('runtime-manifest.json', 'runtime/vm/intraday-market.mjs',
                         'runtime/vm/delayed-session-tape.mjs', 'runtime/vm/history-chart.mjs'):
                with self.subTest(name=name), self.assertRaises(ValueError):
                    app.runtime_members(self.filtered(archive, entries, './' + name))
            original = archive.extractfile
            for name in ('./runtime-manifest.json', './runtime/vm/server.mjs'):
                def altered(e):
                    return io.BytesIO(b'{}') if e.name == name else original(e)
                with patch.object(archive, 'extractfile', altered), self.assertRaisesRegex(ValueError, 'SHA-256'):
                    app.runtime_members(archive)
        self.assertFalse(self.dest.exists())

    @staticmethod
    def filtered(archive, entries, removed):
        class Members(list):
            extractfile = staticmethod(archive.extractfile)
        return Members(e for e in entries if e.name != removed)

    def test_verifier_refuses_missing_extra_drift_and_links(self):
        self.run_cli('stage', True)
        target = self.dest / 'vm/history-chart.mjs'
        original = target.read_bytes()
        target.unlink()
        self.run_cli('verify', False)
        target.write_bytes(b'x' + original[1:])
        self.run_cli('verify', False)
        target.write_bytes(original)
        for extra in ('extra', 'vm/dist/extra'):
            path = self.dest / extra
            path.touch()
            self.run_cli('verify', False)
            path.unlink()
        sibling = self.root / 'copy'
        target.rename(sibling)
        target.symlink_to(sibling)
        self.run_cli('verify', False)
        target.unlink()
        os.link(sibling, target)
        self.run_cli('verify', False)
        target.unlink()
        sibling.rename(target)
        folder = self.dest / 'vm/dist'
        folder.rename(sibling)
        folder.symlink_to(sibling)
        self.run_cli('verify', False)

    def test_failed_readback_cleans_up(self):
        original = app.verify
        def drift(path, files):
            (path / 'vm/server.mjs').write_bytes(b'changed')
            original(path, files)
        with patch.object(app, 'verify', drift), self.assertRaises(ValueError):
            app.stage(self.dest, files)
        self.assertEqual(list(self.root.iterdir()), [])

    def test_racing_empty_destination_survives(self):
        original = app.publish
        def race(temp, dest):
            dest.mkdir()
            original(temp, dest)
        with patch.object(app, 'publish', race), self.assertRaises(FileExistsError):
            app.stage(self.dest, files)
        self.assertEqual(list(self.root.iterdir()), [self.dest])
        self.assertEqual(list(self.dest.iterdir()), [])


unittest.main(verbosity=2)
