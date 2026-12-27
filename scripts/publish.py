"""Publish selected project files using the workstation's restricted SSH identity."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
KEY = str(Path.home()/'.ssh/ymf_employee_box_publish')
HOST = os.environ.get('YMF_PUBLISH_HOST', 'yg.payymf.com')


def remote(op, data=None):
    args = ['ssh', '-F', '/dev/null', '-T', '-oBatchMode=yes', '-oConnectTimeout=10',
            '-oIdentitiesOnly=yes', '-oIdentityAgent=none', '-oClearAllForwardings=yes',
            '-oStrictHostKeyChecking=yes', '-oHostKeyAlgorithms=ssh-ed25519',
            '-oUserKnownHostsFile='+KEY+'.known_hosts', '-oGlobalKnownHostsFile=/dev/null',
            '-oUpdateHostKeys=no', '-i', KEY, 'ymf-publish@'+HOST, op]
    payload = json.dumps(data).encode() if data else b''
    out = subprocess.run(args, input=payload, stdout=subprocess.PIPE, timeout=180, check=True)
    return json.loads(out.stdout)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('op', choices=['status', 'check', 'publish'])
    parser.add_argument('files', nargs='*', help='Paths relative to the project root')
    parser.add_argument('--digest', help='Exact release digest printed by check')
    args = parser.parse_args()
    current = remote('status')
    print('Current release', current['release'], current['version'])
    if args.op == 'status':
        return
    if not args.files:
        sys.exit('List the exact project files to send.')
    files = {}
    for name in args.files:
        p = ROOT/name
        if (not p.is_file() or p.resolve() != p or p.relative_to(ROOT).as_posix() != name
                or any(part.startswith('.') for part in p.parts[len(ROOT.parts):])
                or not (name.startswith(('web/', 'server/', 'modules/'))
                        or name in ('package.json', 'miniprogram/catalog.json'))):
            sys.exit('Invalid project file')
        files[name] = base64.b64encode(p.read_bytes()).decode()
    data = dict(version=current['version'], files=files)
    digest = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
    if args.op == 'publish' and digest != args.digest:
        sys.exit('Run check first. The release or selected files may have changed.')
    result = remote(args.op, data)
    print('Changed files', result['changed'])
    if args.op == 'check':
        print('Checked digest', digest)
    elif result['published']:
        after = remote('status')
        if (after['release'] != result['published']
                or any(after['files'].get(name) != hashlib.sha256(base64.b64decode(value)).hexdigest()
                       for name, value in files.items())):
            sys.exit('Unexpected live release or file digest. Check the service before retrying.')
        print('Published', result['published'])
    else:
        print('Already current. No restart.')


if __name__ == '__main__':
    main()
