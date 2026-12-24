"""Read-only checks from 1477207012a627af97255f3db543b54ecb3b96f1 ops/stage-runtime.py.
Pinned to the chart-only resume candidate, with no staging or activation code.
"""
import hashlib
import io
import json
import os
from pathlib import Path
import stat
import tarfile

REVISION = '6992ba0edfd0e19b21429731a270f3548c85b31f'
KIT = '20b173a8340808e6147f49b6acfe4a954a28225d27db9498db1a4fe6ab357fe7'
MANIFEST = '1b94b7fca8c0e4ed64ef7b935448d78425f147e6d0cb80a504697f1055bb8d42'

ROLLBACK_REVISION = '457ac9a006af5eaf6f555d32bb24ff78c42c7ea0'
ROLLBACK_KIT = '92021337632f02d9db8a32d1f8432af95410f6a4838d05f05d680531c397de18'
ROLLBACK_MANIFEST = '89cd1184da668efd20dd9130bf311c8ba7634a420fffd11c9b4c6e676b2fe890'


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
    data = read_file(checked_path(path), 615114 if rollback else 617550)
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
