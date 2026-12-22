# AxolochiCraft client (Minecraft 1.21.1 + NeoForge 21.1.268)

AxolochiCraft uses the IdeunClient Aero HTML build as its base. The base build
is one 147 MB HTML page. Its game core is compiled WebAssembly, so this folder
keeps the parts that ARE readable source and rebuilds the page from them.

Read `SOURCE_NOTES.md` first.

## Layout

- `index.html` - small loader page for GitHub Pages. Links to the playable HTML.
- `tools/extract_sources.py` - cuts the base HTML into byte-faithful JS source
  files in `src/web/` and records byte offsets in `src/web/parts.json`.
- `tools/repack.py` - joins `src/web/` and the original payloads back into a
  working HTML. `--brand` changes the page title to AxolochiCraft.
- `checks/boot_check.mjs` - headless Chromium boot test.
- `src/web/` - extracted sources (committed by the workflow on the first run):
  `shell.html`, `eagler-modmenu.js`, `preload.js`, `src-rt.js`,
  `rapier-embed.js`, `eagler-platform.js`, `guard.js`, `boot-and-assets.js`.
- `MODS.md` - the 18 mods, versions, source pages and licenses.
- `get-mod-sources.sh` - clones the mod sources we could find into `vendor/`.

## Build (GitHub Actions)

Workflow `.github/workflows/axolochicraft.yml` runs on pushes to this branch:

1. Downloads the base aero HTML and checks its SHA-256.
2. Runs `extract_sources.py` to refresh `src/web/`.
3. Repacks `dist/AxolochiCraft-1.21.1-aero.html` (`--brand`) and a second
   copy without changes, which must match the original SHA-256.
4. Runs the headless Chromium boot check.
5. Commits `src/web/` back with `[skip ci]`.
6. Uploads the HTML artifact and release asset.

## Mobile build

Workflow `.github/workflows/axolochicraft-mobile.yml` runs on pushes that touch
`src/mobile/`, `tools/repack.py`, `checks/boot_check.mjs` or the workflow:

1. Downloads the base aero HTML and checks its SHA-256.
2. Extracts `src/web/`.
3. Repacks `dist/AxolochiCraft-mobile.html` with `--brand --mobile` (touch overlay).
4. Runs the headless Chromium boot check with `--mobile`.
5. Publishes release tag `axolochicraft-mobile-N` (kept alongside earlier tags).

The mobile overlay and its viewport/fullscreen/safe-area/typing-bridge code live in
`src/mobile/mobile-controls-a.js` and `mobile-controls-b.js`. Desktop output is
unchanged: the mobile path is only active with `--mobile`.

Mobile-3 (`axolochicraft-mobile-3`) adds a hidden textarea typing bridge so the
Android soft keyboard opens on text fields, forwarding chars to the game queue;
asset SHA-256 `49f39e12b933a348790a6adebe2ac8f676a54ccc2db6535ce4bb8d55b77be4c5`,
size 147,103,093 bytes.

Mobile-4 (`axolochicraft-mobile-4`) rebrands the in-game title screen to
Axolochi's Craft by patching the wasm string `IdeunClient 1.21.1 NeoForge v1.0`
to `Axolochi's Craft 1.21.1 NeoForge` (equal length, 32 bytes); keeps the
mobile-3 typing bridge; asset SHA-256
`a5af8df44827a653875b58e4f9bf50225bf396f5228b93f6d82ba5703315c2f3`,
size 146,904,989 bytes.

Mobile-5 (`axolochicraft-mobile-5`) makes a floating Kb button the only way to
open the soft keyboard on menus and in game; canvas and text-field taps also try
to focus the hidden textarea; keeps the title rebrand and typing bridge; asset
SHA-256 `ebc15e826da65c10566f01e51f810451bb1ccd6c80daa1bfdf392f889aa5c1df`,
size 146,907,061 bytes.

Mobile-6 (`axolochicraft-mobile-6`) opens the soft keyboard only from the Kb
button: canvas and menu text-field taps no longer auto-focus the hidden textarea,
so Minecraft can select the tapped field; adds a Next button that sends Tab to
move between fields; keeps the Kb button, title rebrand, typing bridge (chars
[2,codepoint], Backspace 259, Enter 257, Tab 258, Escape 256), Fullscreen,
viewport and safe-area fixes; asset SHA-256
`3d94057825bb55dfe994f43b593094cecdd97a6227ef096a88fb87bf1afff90f`,
size 146,906,948 bytes.

Desktop asset (`axolochicraft-1.21.1`) uses the same title patch; SHA-256
`0b6741b2befd97b1c7dd1b6997dc85c46836905bf0f62c69dbf7b60f78f50a55`,
size 146,892,711 bytes.

## License

Our scripts, docs and loader page are MIT. The base HTML, the Ideun core and
the 18 mods keep the licenses of their authors. No mod jar is redistributed.
