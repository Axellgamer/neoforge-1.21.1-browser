# The 18 mods in IdeunClient Aero (AxolochiCraft base)

License and source data: Modrinth API, checked 2026-12-21. Versions are the
resolved 1.21.1 NeoForge files from the server pack (Modrinth files on or
before 2026-12-15). "Not verified" means the mod has no 1.21.1 NeoForge file
on Modrinth, so the exact version inside the client is unknown.
Three versions match strings found inside the client wasm: Lithium 0.15.4,
Create: Connected 1.3.4, CBC: Advanced Technologies 0.1.4c.

| # | Mod (mod id) | Version | Source or page | License |
|---|---|---|---|---|
| 1 | Lithium (`lithium`) | mc1.21.1-0.15.4-neoforge | https://github.com/caffeinemc/lithium-fabric | LGPL-3.0-only |
| 2 | Flywheel (`flywheel`) | not verified | https://github.com/Creators-of-Create/Flywheel | MIT |
| 3 | Ponder (`ponder`) | not verified | https://github.com/Creators-of-Create/Ponder | MIT |
| 4 | Create (`create`) | 6.0.10+mc1.21.1 | https://github.com/Creators-of-Create/Create | Create Mod License |
| 5 | Veil (`veil`) | 4.5.3 | https://github.com/FoundryMC/Veil | LGPL-3.0-only |
| 6 | Sable (`sable`) | 2.0.6+mc1.21.1 | https://github.com/ryanhcode/sable | PolyForm Shield 1.0.0 |
| 7 | Create Simulated (`simulated`) | not verified | https://github.com/Creators-of-Aeronautics/Simulated-Project | Simulated Project License |
| 8 | Create Offroad (`offroad`) | not verified | repo not confirmed | not verified |
| 9 | Create Aeronautics (`aeronautics`) | 1.3.3+mc1.21.1 | https://github.com/Creators-of-Aeronautics/Simulated-Project | Simulated Project License |
| 10 | Ritchie's Projectile Library (`ritchiesprojectilelib`) | 2.1.2 | https://github.com/Wagers-of-Industrial-Warfare/RitchiesProjectileLib | MIT |
| 11 | Create Big Cannons (`createbigcannons`) | 5.11.7 | https://github.com/Cannoneers-of-Create/CreateBigCannons | Create Big Cannons License |
| 12 | Create Propulsion: Simulated (`createpropulsion`) | 2.1 | https://github.com/Propulsion-Team/create-propulsion-simulated | GPL-3.0 + CC-BY-NC-SA-4.0 |
| 13 | Create: Connected (`create_connected`) | 1.3.4-mc1.21.1 | https://github.com/hlysine/create_connected | AGPL-3.0-or-later |
| 14 | Create Big Cannons: Advanced Technologies (`cbc_at`) | 0.1.4c-1.21.1 | https://modrinth.com/mod/create-big-cannons-advanced-technologies | MIT |
| 15 | CBC Modern Warfare (`cbcmodernwarfare`) | not verified | source not published | not verified |
| 16 | Create: Warnautics (`cbc_more_content`) | 1.1 | https://github.com/ssbaxys/create-warnautics | GPL-3.0-or-later |
| 17 | Create: Aeroworks (`aeroworks`) | 1.5.0+mc1.21.1 | https://modrinth.com/mod/create-aeroworks | Create Aeroworks License |
| 18 | Create: Copycats+ (`copycats`) | 3.0.11+mc.1.21.1-neoforge | https://github.com/copycats-plus/copycats | All Rights Reserved |

## Notes

- No mod jar is stored in this repo. `get-mod-sources.sh` clones the public
  sources it can find into `vendor/` (gitignored).
- Create, Sable, Simulated Project, Create Big Cannons, Create Aeroworks and
  Copycats+ have custom licenses. Check them before you redistribute anything.
- The 18 mods are part of the compiled Ideun client (its author put them
  there). See `SOURCE_NOTES.md`.
- Server pack: branch `ideun-aero-server`, folder `ideun-client/server-pack/`.
