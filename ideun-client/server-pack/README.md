# Server pack - Minecraft 1.21.1 + NeoForge 21.1.268 + Create Aeronautics mods

Use a host with Java 21, at least 6 GB RAM and a public IP/port. The browser
client joins Java servers through a Wisp relay (default `wss://anura.pro/`),
so the server port must be reachable from the internet.

## Steps

1. Run `bash setup-server.sh /path/to/server`.
2. Add the manual mods listed below to `mods/`.
3. Set `online-mode=false` in `server.properties` (the browser class opens
   Java servers in offline mode; sign-in is optional for online-mode hosts).
4. Accept the EULA (`eula=true`), start with `./run.sh`.
5. In the client: Multiplayer > Direct Connection > `java://YOUR_HOST:25565`.
   To keep CBC off (see below), open the HTML with
   `#eaglermods=createbigcannons,cbc_at,cbcmodernwarfare,cbc_more_content;`.

## Mods (exact working versions)

| Mod | Version | Notes |
|---|---|---|
| Lithium | 0.15.4 | |
| Create | 6.0.10 | Flywheel 1.0.6 and Ponder 1.0.82 come inside Create |
| Veil | 4.3.2 | |
| Sable | 2.0.6 | |
| Create Aeronautics | 1.3.3 | bundled; includes Simulated and Offroad |
| Ritchie's Projectile Library | 2.1.2 | |
| Create Big Cannons | 5.11.7 | keep off until CBC decode bug is fixed |
| Create Propulsion: Simulated | 2.1 | |
| Create: Connected | 1.3.4 | |
| Create Big Cannons: Advanced Technologies | 0.1.4c | keep off |
| CBC Neo Warfare | 0.0.6v | manual jar; keep off |
| Create: Warnautics | 1.0.8 | keep off |
| Create: Aeroworks | 1.5.0 | |
| Create: Copycats+ | 3.0.11 | |

Manual jars (not on Modrinth for 1.21.1 NeoForge): CBC Neo Warfare 0.0.6v.
All other mods resolve from Modrinth.

## CBC decode bug

With Create Big Cannons / CBC AT / CBC Neo Warfare / Warnautics enabled, the
client disconnects on a CBC custom payload decode error. The CBC author has
been told. Until fixed, keep those four mods off on both client and server.
A verified join succeeded with them off and the same four jars removed from
the server.

## Version check against the client

The client wasm contains these version strings, which match the table:
`0.15.4` (Lithium), `1.3.4` (Create: Connected), `0.1.4c` (CBC: Advanced
Technologies). Still, NeoForge registry sync needs exact mod versions. If the
join fails with a registry/mod mismatch, get the exact jars from the build
author. The client's built-in Mods overlay (title screen > Mods) lists the
mod names and lets you turn mods off for a vanilla test.

## Status

Join verified end to end with CBC off: the player spawned in the world on
`razorrealms733.mcsh.gg`. Not tested with CBC on. This sandbox cannot host a
public server for the Wisp relay. Setup script logic follows the official
NeoForge 21.1.268 installer.
