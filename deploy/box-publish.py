"""Fixed commands for the employee-box publisher. Never run submitted code as root."""
import base64
import fcntl
import grp
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import time

ROOT = Path('/data/employee-box')
RELEASES = ROOT / 'releases'
LIVE = ROOT / 'current'
MAX_BODY = 12 * 1024 * 1024
ALLOWED = re.compile(
    r'package\.json|miniprogram/catalog\.json|'
    r'(?:web|server|modules)/(?:[a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*'
    r'\.(?:js|cjs|css|html|json|axml|acss|png|jpe?g|svg|webp|ico|txt|pdf|xlsx|zip)'
)


def require(value):
    if not value:
        raise ValueError('invalid request or deployment state')


def trusted(path, directory=False):
    st = path.lstat()
    require(not st.st_mode & 0o022 and st.st_uid == 0)
    require((stat.S_ISDIR if directory else stat.S_ISREG)(st.st_mode))


def snapshot():
    for folder in (ROOT, RELEASES):
        trusted(folder, True)
    root = LIVE.resolve(strict=True)
    require(LIVE.is_symlink() and root.parent == RELEASES)
    trusted(root, True)
    hashes = {}
    for path in root.rglob('*'):
        require(not path.is_symlink())
        trusted(path, path.is_dir())
        name = path.relative_to(root).as_posix()
        if path.is_file() and ALLOWED.fullmatch(name):
            hashes[name] = hashlib.sha256(path.read_bytes()).hexdigest()
    require('server/start.cjs' in hashes and 'web/index.html' in hashes)
    version = hashlib.sha256(json.dumps(hashes, sort_keys=True).encode()).hexdigest()
    return root, {'version': version, 'files': hashes}


def decode(body, manifest):
    require(len(body) <= MAX_BODY)
    request = json.loads(body)
    require(request['version'] == manifest['version'])
    files = request['files']
    require(isinstance(files, dict) and 1 <= len(files) <= 160)
    changes = {}
    for name, encoded in files.items():
        require(len(name) <= 180 and ALLOWED.fullmatch(name) and '..' not in name)
        data = base64.b64decode(encoded, validate=True)
        if hashlib.sha256(data).hexdigest() != manifest['files'].get(name):
            changes[name] = data
    return changes


def validate(changes):
    for name, data in changes.items():
        if name.endswith(('.js', '.cjs')):
            kind = 'commonjs' if name.endswith('.cjs') else 'module'
            subprocess.run(['/usr/sbin/runuser', '-u', 'employee-box', '--',
                            '/usr/bin/node', '--input-type='+kind, '--check'],
                           cwd='/', input=data, timeout=8, check=True,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        elif name.endswith('.json'):
            json.loads(data)


def switch(target, link):
    link.symlink_to(target)
    os.replace(link, LIVE)
    subprocess.run(['/usr/bin/systemctl', 'restart', 'employee-box.service'],
                   timeout=45, check=True, stdin=subprocess.DEVNULL)


def ready():
    for _ in range(15):
        check = subprocess.run(['/usr/bin/curl', '-q', '--noproxy', '*', '-fsS',
                                '--max-time', '2', '-H', 'Content-Type: application/json',
                                '-d', '{}', 'http://127.0.0.1:8788/api/mode'],
                               stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        if check.returncode == 0 and check.stdout.strip() == b'{"demo":false}':
            return True
        time.sleep(0.3)
    return False


def publish(old, changes):
    group = grp.getgrnam('employee-box').gr_gid
    require(shutil.disk_usage(RELEASES).free > 1024 ** 3)
    new = Path(tempfile.mkdtemp(prefix='ssh-', dir=RELEASES))
    shutil.copytree(old, new, dirs_exist_ok=True)
    for name, data in changes.items():
        path = new / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    for path in [new, *new.rglob('*')]:
        os.chown(path, 0, group)
        path.chmod(0o750 if path.is_dir() else 0o640)
    require(LIVE.resolve() == old)
    link = ROOT / ('.next-' + new.name)
    try:
        switch(new, link)
        require(ready())
    except Exception:
        if LIVE.resolve() == new:
            switch(old, link)
        raise
    return new.name


def main():
    os.umask(0o077)
    op, = sys.argv[1:]
    require(op in ('status', 'check', 'publish'))
    body = sys.stdin.buffer.read(MAX_BODY+1) if op != 'status' else None
    trusted(ROOT, True)
    with (ROOT / '.activate.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        old, manifest = snapshot()
        if op == 'status':
            return dict(manifest, release=old.name)
        changes = decode(body, manifest)
        validate(changes)
        released = publish(old, changes) if op == 'publish' and changes else None
        return {'changed': sorted(changes), 'published': released}


if __name__ == '__main__':
    try:
        print(json.dumps(main()))
    except Exception:
        sys.exit('Request rejected or publication failed. Check the current version and files.')
