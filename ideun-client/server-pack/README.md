# Server pack - Minecraft 1.21.1 + NeoForge 21.1.268 + Create Aeronautics mods

Use a host with Java 21, at least 6 GB RAM and a public IP/port. The browser
client joins Java servers through a Wisp relay (default `wss://anura.pro/`),
so the server port must be reachable from the internet.

## Steps

1. Run `bash setup-server.sh /path/to/server`.
2. Add the five manual mods listed at the end of the script output to `mods/`.
3. Set `online-mode=false` in `server.properties` (the browser class opens
   Java servers in offline mode; sign-in is optional for online-mode hosts).
4. Accept the EULA (`eula=true`), start with `./run.sh`.
5. In the client: Multiplayer > Direct Connection > `java://YOUR_HOST:25565`.

## Mods resolved from Modrinth (latest 1.21.1 NeoForge build on/before 2026-12-15)

| Mod | Version |
|---|---|
| Lithium | mc1.21.1-0.15.4-neoforge |
| Create | 6.0.10+mc1.21.1 |
| Veil | 4.5.3 |
| Sable | 2.0.6+mc1.21.1 |
| Create Aeronautics | 1.3.3+mc1.21.1 (bundled) |
| Ritchie's Projectile Library | 2.1.2 |
| Create Big Cannons | 5.11.7 |
| Create Propulsion: Simulated | 2.1 |
| Create: Connected | 1.3.4-mc1.21.1 |
| Create Big Cannons: Advanced Technologies | 0.1.4c-1.21.1 |
| Create: Warnautics | 1.1 |
| Create: Aeroworks | 1.5.0+mc1.21.1 |
| Create: Copycats+ | 3.0.11+mc.1.21.1-neoforge |

Manual (not on Modrinth for 1.21.1 NeoForge): Flywheel, Ponder, Create Simulated,
Create Offroad, CBC Modern Warfare.

## Version check against the client

The client wasm contains these version strings, which match the table:
`0.15.4+mc1.21.1` (Lithium), `1.3.4-mc1.21.1` (Create: Connected),
`0.1.4c-1.21.1` (CBC: Advanced Technologies). The aero HTML is dated
2026-12-15, so newer files (Sable 2.0.7, Veil 4.6.0) are likely newer than
the client. Still, NeoForge registry sync needs exact mod versions. If the
join fails with a registry/mod mismatch, get the exact jars from the build
author. The client's built-in Mods overlay (title screen > Mods) lists the
mod names and lets you turn mods off for a vanilla test.

## Status

Not tested end to end. This sandbox cannot host a public server for the Wisp
relay. Setup script logic follows the official NeoForge 21.1.268 installer.
