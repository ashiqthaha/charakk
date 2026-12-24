"""Read-only checks from 1477207012a627af97255f3db543b54ecb3b96f1 ops/stage-runtime.py.
Pinned to the chart-only repeat candidate, with no staging or activation code.
"""
import hashlib
import io
import json
import os
from pathlib import Path
import stat
import tarfile

REVISION = '1f77266e517ee0cce35b27202cda0b2f8190ca1c'
KIT = '213777b33e73116602988a5fda27baebe03c43dd546d418ed2bbf4f899336dfb'
MANIFEST = 'be8b91edf4020f4c4cf25a2ff175c6ac20068425c88ba184300022a02fec923a'


ROLLBACK_REVISION = '0d1aee48c547a9e4ee7a76cb506f1d63e5463bff'
ROLLBACK_KIT = 'c3e9fc87625771cb8ddccc68e6b70177a05e95f22598424d08054555024cf1cc'
ROLLBACK_MANIFEST = 'af39a6e853927a1fd5006914f2d7f07ddce070fbff70e090921a6d524315908f'


def require(ok, message):
    if not ok:
        raise ValueError(message)


def checked_path(path):
    require('..' not in path.parts, 'parent traversal refused')
    path = path.absolute()
    for part in (*reversed(path.parents), path):
        require(not part.is_symlink(), 'symlink in path')
    return path


def read_file(path, limit):
    info = path.lstat()
    require(not info.st_mode & 0o022, 'writable by others')
    require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1, 'expected unlinked regular file')
    with open(path, 'rb', opener=lambda p, flags: os.open(p, flags | os.O_NOFOLLOW)) as f:
        data = f.read(limit + 1)
    require(len(data) <= limit, 'oversized file')
    return data


def digest(data):
    return hashlib.sha256(data).hexdigest()


def directories(files):
    return {str(Path(name).parent) for name in files} - {'.'}


def load_kit(path, *, rollback=False):
    # Authenticate the entire snapshot before parsing any archive member.
    data = read_file(checked_path(path), 611232)
    require(digest(data) == (ROLLBACK_KIT if rollback else KIT), 'kit SHA-256 mismatch')
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as archive:
        return runtime_members(archive, ROLLBACK_MANIFEST if rollback else MANIFEST)


def runtime_members(archive, manifest_pin):
    entries = {}
    for entry in archive:
        require(entry.name not in entries, 'duplicate archive member')
        require(entry.isdir() or entry.isreg(), 'archive link or special file')
        entries[entry.name] = entry
    name = './runtime-manifest.json'
    require(name in entries and entries[name].isreg(), 'missing manifest')
    raw = archive.extractfile(entries[name]).read()
    require(digest(raw) == manifest_pin, 'manifest SHA-256 mismatch')
    expected = json.loads(raw)
    require(len(expected) == 18 and 'vm/dist/exercise-client.js' not in expected, 'expected 18 files')
    root = './runtime/'
    names = {n[len(root):] for n in entries if n.startswith(root)}
    require(names == set(expected) | directories(expected), 'runtime inventory mismatch')
    require(entries['./runtime'].isdir() and
            all(entries[root + d].isdir() for d in directories(expected)), 'invalid directories')
    files = {}
    for rel, pin in expected.items():
        member = entries[root + rel]
        require(member.isreg(), 'expected regular archive member')
        files[rel] = archive.extractfile(member).read()
        require(digest(files[rel]) == pin, 'file SHA-256 mismatch: ' + rel)
    return files


def verify(path, files):
    path = checked_path(path)
    require(path.is_dir() and not path.stat().st_mode & 0o022, 'expected runtime directory')
    dirs = directories(files)
    remaining = set(files) | dirs
    for folder in ('', *sorted(dirs)):
        for child in (path / folder).iterdir():
            rel = str(child.relative_to(path))
            require(rel in remaining, 'unexpected runtime entry')
            remaining.remove(rel)
            if rel in dirs:
                require(stat.S_ISDIR(child.lstat().st_mode) and not child.lstat().st_mode & 0o022, 'expected real directory')
            else:
                require(read_file(child, len(files[rel])) == files[rel], 'file drift: ' + rel)
    require(not remaining, 'missing runtime entry')
