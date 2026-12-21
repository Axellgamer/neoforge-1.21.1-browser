#!/usr/bin/env python3
"""Build an AxolochiCraft HTML from src/web/ sources and the original payloads.

Usage: repack.py --base <aero.html> --web <src/web> --out <file.html>
                 [--brand] [--expect-original]

--brand changes only the page <title> to AxolochiCraft.
--expect-original fails unless the output matches the base SHA-256 exactly.
"""
import argparse, hashlib, json, os, re, sys

def sha(b): return hashlib.sha256(b).hexdigest()

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', required=True)
    ap.add_argument('--web', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--brand', action='store_true')
    ap.add_argument('--expect-original', action='store_true')
    a = ap.parse_args()
    base = open(a.base, 'rb').read()
    meta = json.load(open(os.path.join(a.web, 'parts.json')))
    if sha(base) != meta['base_sha256']:
        print('ERROR: base SHA-256 does not match parts.json'); return 1
    shell = open(os.path.join(a.web, 'shell.html'), 'rb').read()
    by_name = {p['name']: p for p in meta['parts']}

    def part_bytes(name):
        if name not in by_name:
            raise SystemExit('unknown part marker %r' % name)
        p = by_name[name]
        if name == 'src-ep':
            return b''.join(open(os.path.join(a.web, f['file']), 'rb').read() for f in p['files'])
        if not p.get('files'):
            return base[p['html_body_start']:p['html_body_end']]
        return open(os.path.join(a.web, p['files'][0]['file']), 'rb').read()

    out = re.sub(rb'__AXC_PART_([A-Za-z0-9_]+)__', lambda m: part_bytes(m.group(1).decode().replace('_', '-')), shell)
    if b'__AXC_PART_' in out:
        print('ERROR: unreplaced part marker'); return 1
    if a.brand:
        out = out.replace(b'<title>Minecraft 1.21.1 (browser)</title>', b'<title>AxolochiCraft 1.21.1 (browser)</title>')
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    open(a.out, 'wb').write(out)
    print('wrote', a.out, len(out), 'bytes sha256', sha(out))
    if a.expect_original and sha(out) != meta['base_sha256']:
        print('ERROR: repacked output differs from base build'); return 1
    if a.expect_original:
        print('OK: repack matches base build byte for byte')
    return 0

if __name__ == '__main__':
    sys.exit(main())
