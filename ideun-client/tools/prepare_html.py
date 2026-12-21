#!/usr/bin/env python3
"""Check an IdeunClient aero HTML file and write the server-ready copy.

The headless tests in TEST_REPORT.md showed the aero build already has the
full multiplayer layer (Wisp Java servers, EaglerX wss, LAN). No bytes are
changed here; this script verifies the known-good build and copies it.
Usage: prepare_html.py <input.html> <output.html> [--allow-unknown]
"""
import hashlib, shutil, sys

KNOWN = {
    '5b7ece96ea79809ea7ed889690d77426e6f35c3aac6ba550c212b51e0b84f2bf':
        'IdeunClient aero 1.21.1 (147,090,808 bytes) - tested 2026-12-21',
}

def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if len(args) != 2:
        print(__doc__); return 2
    src, dst = args
    h = hashlib.sha256()
    size = 0
    with open(src, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk); size += len(chunk)
    digest = h.hexdigest()
    print('input sha256:', digest, 'size:', size)
    if digest not in KNOWN:
        print('WARNING: unknown build sha256 (upstream file changed?)')
        if '--allow-unknown' not in sys.argv:
            return 1
    else:
        print('known build:', KNOWN[digest])
    data = open(src, 'rb').read()
    if b'id="eagler-modmenu"' not in data or b'EP.net' not in data:
        print('ERROR: this does not look like the IdeunClient aero build')
        return 1
    shutil.copyfile(src, dst)
    print('wrote', dst, '(bytes unchanged; client networking needed no patch)')
    return 0

if __name__ == '__main__':
    sys.exit(main())
