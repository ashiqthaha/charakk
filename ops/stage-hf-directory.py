"""Offline HF/IEX directory verification and resumable staging. Linux only."""
import ctypes
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys

PIN = re.compile('[0-9a-f]{64}')
MANIFEST = 'manifest.json'
REPORTS = {'merge-report.json', 'import-report.json'}
MAX = 150 * 366
LIMIT = 2_000_000_000


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def unique(pairs):
    result = dict(pairs)
    require(len(result) == len(pairs), 'duplicate JSON key')
    return result


def parse(data):
    return json.loads(data.decode('utf8'), object_pairs_hook=unique)


def stamp(s):
    return s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns


def directory(path):
    s = path.lstat()
    require(path.is_absolute() and path.resolve(strict=True) == path and
            stat.S_ISDIR(s.st_mode) and s.st_uid == os.getuid() and
            stat.S_IMODE(s.st_mode) == 0o700, 'private directory required')
    return stamp(s)


def inventory(path):
    before = directory(path)
    files = {}
    size = 0
    with os.scandir(path) as entries:
        for entry in entries:
            name = entry.name
            require(len(files) < MAX + 2 and (name == MANIFEST or name in REPORTS or
                    re.fullmatch(r'[0-9a-f]{64}\.json', name)), 'unexpected file')
            s = entry.stat(follow_symlinks=False)
            limit = 12_000_000 if name == MANIFEST or name in REPORTS else 2_000_000
            size += s.st_size
            require(stat.S_ISREG(s.st_mode) and s.st_nlink == 1 and s.st_uid == os.getuid()
                    and stat.S_IMODE(s.st_mode) in (0o400, 0o600)
                    and 0 < s.st_size <= limit and size <= LIMIT, 'unsafe file or size')
            files[name] = stamp(s)
    require(before == directory(path), 'directory changed')
    return before, files


def read(path, expected):
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as f:
        require(stamp(os.fstat(f.fileno())) == expected, 'file changed')
        data = f.read(expected[2] + 1)
        require(len(data) == expected[2] and stamp(os.fstat(f.fileno())) == expected, 'read changed')
        return data


def catalog(source, files, pin):
    require(PIN.fullmatch(pin) and MANIFEST in files, 'missing pin or manifest')
    raw = read(source / MANIFEST, files[MANIFEST])
    require(hashlib.sha256(raw).hexdigest() == pin, 'manifest mismatch')
    manifest = parse(raw)
    sessions = manifest['sessions']
    require(isinstance(sessions, list) and 1 <= len(sessions) <= MAX, 'session count')
    names = {}
    for row in sessions:
        digest = row['sha256']
        require(PIN.fullmatch(digest) and digest+'.json' not in names, 'invalid or duplicate tape')
        names[digest+'.json'] = digest
    names[MANIFEST] = pin
    reports = REPORTS.intersection(files)
    require(len(reports) <= 1 and set(files) - reports == set(names), 'inventory mismatch')
    # Reports stay private. Staged runtime copies omit them. New source
    # reports, when supplied, must match the commitment in the manifest.
    for report in reports:
        audit = parse(read(source / report, files[report]))
        require(audit['sourceId'] == 'hf-iex-raw' and audit['manifestSha256'] == pin,
                'report mismatch')
        if 'provenanceSha256' in manifest:
            del audit['manifestSha256']
            body = json.dumps(audit, separators=(',', ':'), ensure_ascii=False) + '\n'
            require(hashlib.sha256(body.encode()).hexdigest() == manifest['provenanceSha256'],
                    'provenance mismatch')
    return names


def validate(path, pin):
    helper = Path(__file__).resolve().with_name('check-hf-sessions.mjs')
    result = subprocess.run(['node', helper, path, pin], env={'PATH': os.environ['PATH']},
                            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    require(result.returncode == 0 and result.stdout == b'validated\n', 'reader rejected archive')


def add(fd, name, data):
    # Unlinked until complete. A killed writer leaves no partial filename.
    with os.fdopen(os.open('.', os.O_TMPFILE | os.O_WRONLY, 0o600, dir_fd=fd), 'wb') as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
        os.link('/proc/self/fd/' + str(f.fileno()), name, dst_dir_fd=fd, follow_symlinks=True)


def publish(parent, work, target):
    rename = ctypes.CDLL(None, use_errno=True).renameat2
    # Linux RENAME_NOREPLACE. Never fall back to replacing an empty directory.
    if rename(parent, os.fsencode(work.name), parent, os.fsencode(target.name), 1):
        raise OSError(ctypes.get_errno(), 'publish failed')


def process(source, pin, target=None, resume=False):
    initial = inventory(source)
    files = initial[1]
    names = catalog(source, files, pin)
    parent = fd = None
    saved = {}
    try:
        if target is not None:
            directory(target.parent)
            require(source != target.parent and source not in target.parents
                    and target.name not in ('', '..') and not os.path.lexists(target),
                    'new independent destination required')
            parent = os.open(target.parent, os.O_DIRECTORY | os.O_NOFOLLOW)
            fcntl.flock(parent, fcntl.LOCK_EX | fcntl.LOCK_NB)
            work = target.with_name('.' + target.name + '.' + pin + '.partial')
            require(work != source and work not in source.parents, 'overlap')
            if not resume:
                work.mkdir(mode=0o700)
            identity, saved = inventory(work)
            require(saved.keys() <= names.keys(), 'unexpected staged file')
            fd = os.open(work, os.O_DIRECTORY | os.O_NOFOLLOW)
            require(stamp(os.fstat(fd)) == identity, 'staging changed')
        reused = 0
        # Authenticate the entire existing subset before adding anything.
        ordered = sorted(names, key=lambda name: name not in saved)
        for name in ordered:
            digest = names[name]
            data = read(source / name, files[name])
            require(hashlib.sha256(data).hexdigest() == digest, 'content mismatch')
            if name != MANIFEST:
                parse(data)
            if fd is not None:
                if name in saved:
                    require(read(work / name, saved[name]) == data, 'resume mismatch')
                    reused += 1
                else:
                    add(fd, name, data)
        if fd is not None:
            os.fsync(fd)
            ready = inventory(work)
            require(ready[1].keys() == names.keys() and all(
                ready[1][name] == previous for name, previous in saved.items()), 'stage drift')
            validate(work, pin)

        else:
            validate(source, pin)
        require(inventory(source) == initial, 'source changed')
        if fd is not None:
            require(inventory(work) == ready and stamp(os.fstat(fd)) == ready[0] and
                    directory(target.parent) == stamp(os.fstat(parent)), 'output changed')
            publish(parent, work, target)
        return dict(status='verified' if fd is None else 'staged', sessions=len(names)-1,
                    reusedFiles=reused, activation='off')
    finally:
        for handle in (fd, parent):
            if handle is not None:
                os.close(handle)


if __name__ == '__main__':
    os.umask(0o077)
    try:
        mode, src, pin, *rest = sys.argv[1:]
        require((mode == 'verify' and not rest) or (mode in ('stage', 'resume') and len(rest) == 1),
                'usage')
        print(json.dumps(process(Path(src), pin, Path(rest[0]) if rest else None, mode == 'resume')))
    except Exception:
        sys.exit('Archive refused. Check pins, inventory, private paths, reader validation and stage state.')
