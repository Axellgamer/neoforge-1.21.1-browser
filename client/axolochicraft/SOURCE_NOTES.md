# What is source in AxolochiCraft, and what is not

AxolochiCraft is built on the IdeunClient Aero HTML (Minecraft 1.21.1, NeoForge
21.1.268, 18 mods). This file says plainly what we have as source and what we
do not. Nothing here is decompiled. The Ideun core is compiled WebAssembly and
stays that way.

## 1. Our readable source (in this folder)

- `src/web/*` - the JavaScript parts of the base HTML, cut out byte-faithful by
  `tools/extract_sources.py`. `src/web/parts.json` lists the byte range in the
  original HTML for each part.
  - `shell.html` - HTML shell + CSS, with part markers.
  - `eagler-modmenu.js` - Mods overlay and mod gate.
  - `preload.js`, `src-rt.js` - preload line and TeaVM JS runtime glue.
  - `rapier-embed.js` - Sable physics (Rust) as base64 WebAssembly. Readable as
    a file, but it is compiled machine code, not source.
  - `eagler-platform.js` - browser platform layer `EP`, file access, audio,
    WebGL glue, and the Wisp/WebSocket network layer.
  - `guard.js` - crash guard, memory save and reload helper.
  - `boot-and-assets.js` - asset manifest and boot loader.
- `tools/extract_sources.py`, `tools/repack.py`, `checks/boot_check.mjs`,
  `index.html`, docs and the workflow - written for AxolochiCraft.

Repack check: `repack.py --expect-original` reproduces the base HTML byte for
byte (SHA-256 5b7ece96...). `--brand` changes only the page title.

## 2. Third-party source (not in this repo)

The 18 mods are open or source-available projects by other authors. See
`MODS.md` for versions, repositories and licenses. `get-mod-sources.sh`
clones the public repos it can find into `vendor/`.

## 3. Compiled only (in the base HTML, not in this repo)

These payload scripts come from the base HTML and are copied in by `repack.py`:

| Part | Size | What it is |
|---|---|---|
| `d-code` | 53,879,548 bytes | Minecraft 1.21.1 + NeoForge 21.1.268 + the 18 mods, compiled Java bytecode to TeaVM WebAssembly (inside as base64) |
| `d-res` | 66,375,276 bytes | resource pack (textures, sounds, models) |
| `d-emb` | 23,730,300 bytes | embedded runtime data |
| `d-epoxyjs` + `d-epoxywasm` | 13,636 + 517,064 bytes | Wisp/WebSocket TLS (epoxy) |
| `src/web/rapier-embed.js` | 1,984,889 bytes | Sable physics Rust compiled to wasm |

Compiled WebAssembly cannot be turned back into Java source. The original Java
of the Ideun core is not published by its author.

## 4. How to replace the compiled core with our own source later

This is the from-scratch port path (paused, earlier notes in
`BROWSER_STEP_STATUS.md` on `main`):

1. Keep the `EP` platform layer and the Wisp network layer (`eagler-platform.js`).
   They are the part that works with browsers and servers.
2. Compile our own NeoForge 1.21.1 mod (or a patch mod on Create Aeronautics)
   with the ordinary NeoForge ModDevGradle toolchain (already green on `main`).
3. Turn the named Minecraft/NeoForge/mod jars into TeaVM WebAssembly with a
   browser target (TeaVM fork with the Eagler class library and JSO stubs).
4. Build the resource pack (`d-res` equivalent) from the game assets.
5. Pack the parts with `tools/extract_sources.py`-style markers and test with
   `checks/boot_check.mjs`.

Until steps 2-4 work, the client stays dependent on the Ideun compiled core.
