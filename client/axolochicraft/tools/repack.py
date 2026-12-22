#!/usr/bin/env python3
"""Build an AxolochiCraft HTML from src/web/ sources and the original payloads.

Usage: repack.py --base <aero.html> --web <src/web> --out <file.html>
                 [--brand] [--mobile] [--expect-original]
"""
import argparse, hashlib, json, os, re, sys

def sha(b): return hashlib.sha256(b).hexdigest()

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', required=True)
    ap.add_argument('--web', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--brand', action='store_true')
    ap.add_argument('--mobile', action='store_true')
    ap.add_argument('--chromebook', action='store_true')
    ap.add_argument('--expect-original', action='store_true')
    a = ap.parse_args()
    if a.chromebook:
        a.mobile = True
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
            b = b''.join(open(os.path.join(a.web, f['file']), 'rb').read() for f in p['files'])
            if a.mobile:
                b = b.replace(b'if (document.pointerLockElement) { EP.mx += e.movementX * sx; EP.my += e.movementY * sy; }',
                              b'if (document.pointerLockElement || e._syntheticLook) { EP.mx += e.movementX * sx; EP.my += e.movementY * sy; }')
            return b
        if not p.get('files'):
            return base[p['html_body_start']:p['html_body_end']]
        data = open(os.path.join(a.web, p['files'][0]['file']), 'rb').read()
        if a.mobile and name == 'boot-and-assets':
            old = b"  async function unpack(id, gz) {\n    const el = document.getElementById(id);\n    const bytes = (() => {"
            newb = b"  async function unpack(id, gz) {\n    const el = document.getElementById(id);\n    if (!el) throw new Error('Missing game data in this HTML file. The download is incomplete. Download the file again.');\n    const bytes = (() => {"
            if old in data:
                data = data.replace(old, newb, 1)
            elif b"Missing game data in this HTML file" not in data:
                print('WARNING: unpack() pattern not found in boot-and-assets.js')
        return data

    out = re.sub(rb'__AXC_PART_([A-Za-z0-9_]+)__', lambda m: part_bytes(m.group(1).decode().replace('_', '-')), shell)
    if b'__AXC_PART_' in out:
        print('ERROR: unreplaced part marker'); return 1
    if a.brand:
        out = out.replace(b'<title>Minecraft 1.21.1 (browser)</title>', b"<title>Axolochi's Craft 1.21.1 (browser)</title>")
    if a.chromebook:
        tag = b'<script>window.__AXC_CHROMEBOOK=1;self.__EAGLER_FLAGS=(self.__EAGLER_FLAGS||"")+"&nomeshworker&singlethread&meshworkers=0";</script>\n'
        if b'<head>' in out:
            out = out.replace(b'<head>', b'<head>' + tag, 1)
        elif b'</head>' in out:
            out = out.replace(b'</head>', tag + b'</head>', 1)
    if a.mobile:
        mdir = os.path.join(os.path.dirname(os.path.abspath(a.web)), 'mobile')
        mc = b''
        for nm in ('mobile-controls-a.js', 'mobile-controls-b.js', 'mobile-controls.js'):
            pth = os.path.join(mdir if nm.startswith('mobile-controls-') and nm != 'mobile-controls.js' else a.web, nm)
            if nm in ('mobile-controls-a.js', 'mobile-controls-b.js'):
                pth = os.path.join(mdir, nm)
            else:
                pth = os.path.join(a.web, nm)
            if os.path.exists(pth):
                mc += open(pth, 'rb').read()
        if mc:
            tag = b'\n<script>\n' + mc + b'\n</script>\n'
            if b'</body>' in out:
                out = out.replace(b'</body>', tag + b'</body>', 1)
            else:
                out += tag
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
