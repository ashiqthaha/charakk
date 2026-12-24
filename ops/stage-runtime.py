"""Offline Linux staging for the independently verified historical dates kit."""
import argparse
import ctypes
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import stat
import tarfile
import tempfile

REVISION = '3d5e6c1680748488f8fc298ae5b85b2b84aacfa2'
KIT = '4e7af945c203c501bdf0a929b8ef1bf91f106154eda797bf9482e96c1f9a45a7'
MANIFEST = 'e179e3f3dd4945b7e069509696028c25d34c701d1dea7c3c01b2afbfeb6e8b23'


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
    require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1, 'expected unlinked regular file')
    with open(path, 'rb', opener=lambda p, flags: os.open(p, flags | os.O_NOFOLLOW)) as f:
        data = f.read(limit + 1)
    require(len(data) <= limit, 'oversized file')
    return data


def digest(data):
    return hashlib.sha256(data).hexdigest()


def directories(files):
    return {str(Path(name).parent) for name in files} - {'.'}


def load_kit(path):
    # Authenticate the entire snapshot before parsing any archive member.
    data = read_file(checked_path(path), 633305)
    require(digest(data) == KIT, 'kit SHA-256 mismatch')
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as archive:
        return runtime_members(archive)


def runtime_members(archive):
    entries = {}
    for entry in archive:
        require(entry.name not in entries, 'duplicate archive member')
        require(entry.isdir() or entry.isreg(), 'archive link or special file')
        entries[entry.name] = entry
    name = './runtime-manifest.json'
    require(name in entries and entries[name].isreg(), 'missing manifest')
    raw = archive.extractfile(entries[name]).read()
    require(digest(raw) == MANIFEST, 'manifest SHA-256 mismatch')
    expected = json.loads(raw)
    require(len(expected) == 18, 'expected 18 files')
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
    require(path.is_dir(), 'expected runtime directory')
    dirs = directories(files)
    remaining = set(files) | dirs
    for folder in ('', *sorted(dirs)):
        for child in (path / folder).iterdir():
            rel = str(child.relative_to(path))
            require(rel in remaining, 'unexpected runtime entry')
            remaining.remove(rel)
            if rel in dirs:
                require(stat.S_ISDIR(child.lstat().st_mode), 'expected real directory')
            else:
                require(read_file(child, len(files[rel])) == files[rel], 'file drift: ' + rel)
    require(not remaining, 'missing runtime entry')


def publish(temp, dest):
    # Linux RENAME_NOREPLACE also protects a competing empty directory.
    libc = ctypes.CDLL(None, use_errno=True)
    require(hasattr(libc, 'renameat2'), 'renameat2 unavailable')
    if libc.renameat2(-100, os.fsencode(temp), -100, os.fsencode(dest), 1):
        raise OSError(ctypes.get_errno(), 'atomic no-replace rename failed')


def stage(dest, files):
    dest = checked_path(dest)
    require(not os.path.lexists(dest), 'destination already exists')
    temp = Path(tempfile.mkdtemp(dir=dest.parent, prefix='.charakk-stage-'))
    try:
        for rel, data in files.items():
            target = temp / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open('xb') as out:
                out.write(data)
            target.chmod(0o644)
        verify(temp, files)
        publish(temp, dest)
    except BaseException:
        shutil.rmtree(temp)
        raise


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['stage', 'verify'])
    parser.add_argument('kit', type=Path)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    try:
        files = load_kit(args.kit)
        (stage if args.mode == 'stage' else verify)(args.destination, files)
    except (OSError, ValueError, tarfile.TarError) as exc:
        parser.exit(1, f'Refused: {exc}\n')
    print(f'{args.mode} OK {REVISION} 18 files manifest {MANIFEST}')
