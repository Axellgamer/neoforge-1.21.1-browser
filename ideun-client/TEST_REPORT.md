# Test report - IdeunClient aero HTML

Date: 2026-12-21.
Input file: `aero1.21.1.html` from
https://github.com/MatthewIdeunCho/IdeunClient/releases/download/aero/aero1-21-1.zip
SHA-256: `5b7ece96ea79809ea7ed889690d77426e6f35c3aac6ba550c212b51e0b84f2bf`
(147,090,808 bytes).

Test setup: local static HTTP server + headless Chromium (Playwright-core,
ANGLE SwiftShader WebGL2). Mouse clicks sent to the canvas at 1024x640.
No file was modified for these tests.

## Static comparison: aero vs vanilla v1.0

Both HTML files use the same layout: platform JS + TeaVM wasm + resource pack +
asset manifest. Keyword counts for `wss://`, `lan://`, `RTCPeerConnection`,
`WebSocket` are the same in both.

The aero platform JS is NEWER than vanilla v1.0: it adds relay candidate-order
fixes (host candidates after client candidates), a 5 s candidate timeout,
a `?wss` openUrl handler, mod toggles and a crash overlay. Both wasm images
contain the same Java network classes (`eagler.net.Wisp`, `WispConnect`,
`WispBridge`, `EP.net.openUrl`).

Conclusion: no networking code from vanilla v1.0 is missing in aero.

## Runtime tests (aero build)

| Step | Result |
|---|---|
| Boot to title screen | PASS. "NeoForge 21.1.268 (21 mods)". Boot ~55 s. |
| Multiplayer button | PASS. Mojang third-party warning, then Play Multiplayer. |
| Menus | PASS. Accounts, Join LAN, Wisp server, Direct Connection, Add Server, Edit, Delete, Refresh, Back. Server list starts empty. |
| Wisp server screen | PASS. Default `wss://anura.pro/`. |
| Direct Connection `java://mc.hypixel.net:25565` | PASS to login. Log: `Connecting to mc.hypixel.net, 25565`. Screen: "Failed to log in: This server is in online mode. Sign in with a Microsoft account (Multiplayer > Accounts)." |
| Direct Connection `java://play.2p1j.org` | PASS to login. Screen shows the server kick: "This Minecraft version is blocked due to a vulnerability. Update to 26.3." |
| Direct Connection `wss://mc.voidsent.net` | PASS to EaglerX handshake. Screen: "Your client does not support online mode". |
| LAN WebRTC `lan://CODE` | NOT TESTED. |
| Join own NeoForge modded server | NOT TESTED. Needs a reachable server with the same mods. |

## Errors seen at boot that do not block the title screen

- `Hardware information is not available in the browser` (warn)
- `Sable is present but same-tick collision detonation failed to register`
  (`NoSuchMethodException`, warn in mod-worker)
- `UnknownFormatConversionException: Unknown format conversion: g`
  (SLF4J Stopwatch toString in Ponder log lines; harmless)
- `eagler: net/neoforged/fml/VersionChecker$1.run is not available in the browser`
- `Failed to load resource` for the Mojang session server (CORS; guest profile)
- Flywheel backend falls back to `flywheel:off` (SwiftShader)

## Headless quirks (not client bugs)

- Chromium needed local copies of Ubuntu shared libraries and DejaVu fonts
  (the sandbox has no root).
- WebGL texture warning `glTexSubImage2DRobustANGLE` appears under SwiftShader.
