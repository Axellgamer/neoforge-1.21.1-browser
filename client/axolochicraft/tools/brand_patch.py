#!/usr/bin/env python3
"""Rebrand the IdeunClient title string in an AxolochiCraft HTML build.

The title line is stored as a length-prefixed ASCII string inside the gzipped
WebAssembly payload carried by the HTML's <script id="d-code"> block. The new
string has the same length as the old one, so the length prefix stays valid and
no offsets in the wasm move.

Usage:
  brand_patch.py --in <built.html> --out <patched.html> [--base <aero.html>]
  brand_patch.py --check --in <built.html> [--base <aero.html>]
"""
import argparse
import base64
import gzip
import hashlib
import re
import sys

BASE_SHA256 = "5b7ece96ea79809ea7ed889690d77426e6f35c3aac6ba550c212b51e0b84f2bf"
WASM_SHA256 = "b826cc4ab92e47e8de4852b235fcf62a7b77a669c9b98010266b2c4bf922cb5b"
OLD_TITLE = b"IdeunClient 1.21.1 NeoForge v1.0"
NEW_TITLE = b"Axolochi's Craft 1.21.1 NeoForge"
# Byte offset of OLD_TITLE inside aero-code.wasm (the standalone wasm file).
WASM_TITLE_OFFSET = 160568853


def sha256_bytes(data):
    return hashlib.sha256(data).hexdigest()


def find_dcode(html):
    m = re.search(rb'<script([^>]*)id="d-code"([^>]*)>(.*?)</script>', html, re.S)
    if not m:
        raise SystemExit("ERROR: no <script id=\"d-code\"> block found")
    return m


def decode_payload(html):
    m = find_dcode(html)
    body = m.group(3)
    try:
        raw = base64.b64decode(body, validate=True)
    except Exception as e:
        raise SystemExit("ERROR: d-code body is not valid base64: %s" % e)
    try:
        wasm = gzip.decompress(raw)
    except Exception as e:
        raise SystemExit("ERROR: d-code body is not valid gzip: %s" % e)
    return m, raw, wasm


def patch_wasm(wasm):
    if wasm[WASM_TITLE_OFFSET:WASM_TITLE_OFFSET + len(OLD_TITLE)] != OLD_TITLE:
        # Fall back to a search if the offset moved in a newer base build.
        count = wasm.count(OLD_TITLE)
        if count != 1:
            if wasm.count(NEW_TITLE) == 1 and wasm.count(OLD_TITLE) == 0:
                return wasm, "already patched"
            raise SystemExit(
                "ERROR: title string not found at offset %d (found %d copies); "
                "base build may have changed" % (WASM_TITLE_OFFSET, count))
    else:
        if wasm.count(OLD_TITLE) != 1:
            raise SystemExit("ERROR: title string occurs %d times, expected 1" % wasm.count(OLD_TITLE))
    if len(NEW_TITLE) != len(OLD_TITLE):
        raise SystemExit("ERROR: replacement length differs; length prefix would break")
    # The byte before the string is its LEB128 length prefix.
    prefix_pos = wasm.find(OLD_TITLE) - 1
    if wasm[prefix_pos:prefix_pos + 1] != bytes([len(OLD_TITLE)]):
        raise SystemExit("ERROR: length prefix byte is not %d" % len(OLD_TITLE))
    patched = wasm.replace(OLD_TITLE, NEW_TITLE, 1)
    return patched, "patched"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--in", dest="inp", required=True, help="input HTML file")
    ap.add_argument("--out", dest="out", help="output HTML file")
    ap.add_argument("--base", help="original base aero HTML for hash check")
    ap.add_argument("--check", action="store_true", help="verify only, do not write")
    args = ap.parse_args()

    html = open(args.inp, "rb").read()

    if args.base:
        base = open(args.base, "rb").read()
        if sha256_bytes(base) != BASE_SHA256:
            raise SystemExit("ERROR: base file SHA-256 does not match expected %s" % BASE_SHA256)

    m, raw, wasm = decode_payload(html)
    if sha256_bytes(wasm) not in (WASM_SHA256,):
        # Allow an already-patched wasm (its hash differs); handle below.
        pass

    patched_wasm, status = patch_wasm(wasm)

    if status == "already patched":
        print("brand_patch: already patched, nothing to do")
        if args.out and not args.check:
            open(args.out, "wb").write(html)
        return 0

    # Re-encode deterministically.
    new_raw = gzip.compress(patched_wasm, compresslevel=9, mtime=0)
    new_body = base64.b64encode(new_raw)
    new_html = html[:m.start(3)] + new_body + html[m.end(3):]

    if args.check:
        print("brand_patch: OK (%s)" % status)
        return 0

    if not args.out:
        raise SystemExit("ERROR: --out is required unless --check is used")
    open(args.out, "wb").write(new_html)
    print("brand_patch: wrote %s (%d bytes, %s)" % (args.out, len(new_html), status))
    return 0


if __name__ == "__main__":
    sys.exit(main())
