# IdeunClient 1.21.1 (Create Aeronautics) - server support

This folder holds the findings, test harness and server pack for the
IdeunClient aero HTML build (Minecraft 1.21.1, NeoForge 21.1.268, 18 mods).
It is on branch `ideun-aero-server`. The NeoForge build on `main` is unchanged.

## Short answer

The aero HTML already contains the full multiplayer layer. I tested it in
headless Chromium and it reached real servers. No JavaScript change to the
client was needed for the server paths below to open a connection.

## What was tested (headless Chromium, local copy of the aero HTML)

See `TEST_REPORT.md` for details, screenshots and exact console lines.

- Title screen loads with "NeoForge 21.1.268 (21 mods)".
- Multiplayer menu: Accounts, Join LAN, Wisp server, Direct Connection,
  Add Server, Edit, Delete, Refresh, Back.
- Wisp Java-server path: `java://mc.hypixel.net:25565` connected through
  `wss://anura.pro/`. Server reply: "This server is in online mode. Sign in
  with a Microsoft account (Multiplayer > Accounts)."
- Wisp Java-server path: `java://play.2p1j.org` connected and showed the
  server's own kick message (version blocked by the server).
- EaglerX `wss://` path: `wss://mc.voidsent.net` completed the WebSocket
  handshake; server reply: "Your client does not support online mode". That
  server wants Eaglercraft online-mode login.

## What was NOT tested

- Joining a NeoForge 1.21.1 server with the same mods end to end. That needs
the server pack from `server-pack/` on a host that the Wisp relay can reach.
- LAN worlds over WebRTC (`lan://CODE`) between two browser tabs.
- Microsoft account sign-in (`Accounts`).

## Files

- `TEST_REPORT.md`: test matrix and exact error text.
- `test/run.js`: headless Chromium harness used for the tests.
- `server-pack/`: NeoForge 21.1.268 server setup script and mod list.
- `tools/patch_html.py`: checks and marks the upstream aero HTML for mirroring.
