#!/usr/bin/env python3
"""Cut the readable JS parts out of the IdeunClient aero HTML into src/web/.

Every JS part is written byte-faithful. The binary payload scripts (d-code,
d-res, d-emb, d-epoxyjs, d-epoxywasm) stay only in the base HTML; their byte
ranges are recorded in parts.json. shell.html is the HTML shell + CSS with
a __AXC_PART_<name>__ marker where each script body was.
Usage: extract_sources.py <aero.html> <out-dir>
"""
import hashlib, json, os, re, sys

KNOWN = {'5b7ece96ea79809ea7ed889690d77426e6f35c3aac6ba550c212b51e0b84f2bf': 'IdeunClient aero 1.21.1'}
PAYLOADS = ('d-code', 'd-res', 'd-emb', 'd-epoxyjs', 'd-epoxywasm')

def sha(b): return hashlib.sha256(b).hexdigest()
def token(name): return ('__AXC_PART_%s__' % name.replace('-', '_')).encode()

def main():
    if len(sys.argv) < 3:
        print(__doc__); print('usage: extract_sources.py <aero.html> <out-dir>'); return 2
    src, outdir = sys.argv[1], sys.argv[2]
    data = open(src, 'rb').read()
    digest = sha(data)
    print('input', src, len(data), 'bytes sha256', digest)
    if digest not in KNOWN:
        print('ERROR: unknown base build sha256'); return 1
    os.makedirs(outdir, exist_ok=True)
    parts, shell, pos = [], [], 0
    plain_seen = 0
    plain_total = len(re.findall(rb'<script>(.*?)</script>', data, re.S))
    for m in re.finditer(rb'<script([^>]*)>', data):
        attrs = m.group(1).strip()
        bs = m.end(); be = data.find(b'</script>', bs)
        if be < 0: raise SystemExit('unterminated script at %d' % m.start())
        body = data[bs:be]
        name = None
        if b'id="eagler-modmenu"' in attrs: name = 'eagler-modmenu'
        elif b'id="src-rt"' in attrs: name = 'src-rt'
        elif b'id="src-ep"' in attrs: name = 'src-ep'
        elif b'id="guard"' in attrs: name = 'guard'
        elif b'application/octet-stream' in attrs:
            mm = re.search(rb'id="(d-[a-z]+)"', attrs)
            if mm: name = mm.group(1).decode()
        elif attrs == b'':
            plain_seen += 1
            name = 'preload' if plain_seen == 1 else ('boot-and-assets' if plain_seen == plain_total else 'plain%d' % plain_seen)
        if not name: raise SystemExit('unknown script attrs %r at %d' % (attrs, m.start()))
        shell.append(data[pos:bs]); shell.append(token(name)); pos = be
        rec = {'name': name, 'html_body_start': bs, 'html_body_end': be, 'length': len(body), 'sha256': sha(body)}
        if name == 'src-ep':
            cut = body.find(b'// eagler-platform.js')
            if cut < 0: raise SystemExit('no eagler-platform.js marker in src-ep')
            rap, plat = body[:cut], body[cut:]
            open(os.path.join(outdir, 'rapier-embed.js'), 'wb').write(rap)
            open(os.path.join(outdir, 'eagler-platform.js'), 'wb').write(plat)
            rec['files'] = [
                {'file': 'rapier-embed.js', 'offset_in_part': 0, 'length': len(rap), 'sha256': sha(rap)},
                {'file': 'eagler-platform.js', 'offset_in_part': cut, 'length': len(plat), 'sha256': sha(plat)}]
        elif name in PAYLOADS:
            rec['files'] = []
        else:
            open(os.path.join(outdir, name + '.js'), 'wb').write(body)
            rec['files'] = [{'file': name + '.js', 'offset_in_part': 0, 'length': len(body), 'sha256': sha(body)}]
        parts.append(rec)
    shell.append(data[pos:])
    shell_bytes = b''.join(shell)
    open(os.path.join(outdir, 'shell.html'), 'wb').write(shell_bytes)
    meta = {'base_file': os.path.basename(src), 'base_size': len(data), 'base_sha256': digest,
            'shell_sha256': sha(shell_bytes), 'parts': parts}
    open(os.path.join(outdir, 'parts.json'), 'w').write(json.dumps(meta, indent=1) + '\n')
    for p in parts:
        print('  %-16s html[%d:%d] len=%d sha256=%s' % (p['name'], p['html_body_start'], p['html_body_end'], p['length'], p['sha256'][:16]))
    print('shell.html', len(shell_bytes), 'bytes;', len(parts), 'parts')
    return 0

if __name__ == '__main__':
    sys.exit(main())
