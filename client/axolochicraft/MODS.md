# The 18 mods in IdeunClient Aero (AxolochiCraft base)

License and source data: Modrinth API, checked 2026-12-21. Versions are the
exact working set from a verified join (CBC mods off).

| # | Mod (mod id) | Version | Source or page | License | Status |
|---|---|---|---|---|---|
| 1 | Lithium (`lithium`) | 0.15.4 | https://github.com/caffeinemc/lithium-fabric | LGPL-3.0-only | on |
| 2 | Flywheel (`flywheel`) | 1.0.6 (inside Create) | https://github.com/Creators-of-Create/Flywheel | MIT | on |
| 3 | Ponder (`ponder`) | 1.0.82 (inside Create) | https://github.com/Creators-of-Create/Ponder | MIT | on |
| 4 | Create (`create`) | 6.0.10 | https://github.com/Creators-of-Create/Create | Create Mod License | on |
| 5 | Veil (`veil`) | 4.3.2 | https://github.com/FoundryMC/Veil | LGPL-3.0-only | on |
| 6 | Sable (`sable`) | 2.0.6 | https://github.com/ryanhcode/sable | PolyForm Shield 1.0.0 | on |
| 7 | Create Simulated (`simulated`) | bundled in Aeronautics 1.3.3 | https://github.com/Creators-of-Aeronautics/Simulated-Project | Simulated Project License | on |
| 8 | Create Offroad (`offroad`) | bundled in Aeronautics 1.3.3 | repo not confirmed | not verified | on |
| 9 | Create Aeronautics (`aeronautics`) | 1.3.3 | https://github.com/Creators-of-Aeronautics/Simulated-Project | Simulated Project License | on |
| 10 | Ritchie's Projectile Library (`ritchiesprojectilelib`) | 2.1.2 | https://github.com/Wagers-of-Industrial-Warfare/RitchiesProjectileLib | MIT | on |
| 11 | Create Big Cannons (`createbigcannons`) | 5.11.7 | https://github.com/Cannoneers-of-Create/CreateBigCannons | Create Big Cannons License | off (CBC bug) |
| 12 | Create Propulsion: Simulated (`createpropulsion`) | 2.1 | https://github.com/Propulsion-Team/create-propulsion-simulated | GPL-3.0 + CC-BY-NC-SA-4.0 | on |
| 13 | Create: Connected (`create_connected`) | 1.3.4 | https://github.com/hlysine/create_connected | AGPL-3.0-or-later | on |
| 14 | Create Big Cannons: Advanced Technologies (`cbc_at`) | 0.1.4c | https://modrinth.com/mod/create-big-cannons-advanced-technologies | MIT | off (CBC bug) |
| 15 | CBC Neo Warfare (`cbcmodernwarfare`) | 0.0.6v | source not published | not verified | off (CBC bug) |
| 16 | Create: Warnautics (`cbc_more_content`) | 1.0.8 | https://github.com/ssbaxys/create-warnautics | GPL-3.0-or-later | off (CBC bug) |
| 17 | Create: Aeroworks (`aeroworks`) | 1.5.0 | https://modrinth.com/mod/create-aeroworks | Create Aeroworks License | on |
| 18 | Create: Copycats+ (`copycats`) | 3.0.11 | https://github.com/copycats-plus/copycats | All Rights Reserved | on |

## Notes

- No mod jar is stored in this repo.
- `get-mod-sources.sh` clones the public sources it can find into `vendor/`.
- Four CBC mods stay off until the CBC custom-payload decode bug is fixed.
- The client HTML can turn mods off via the URL hash, e.g.
  `#eaglermods=createbigcannons,cbc_at,cbcmodernwarfare,cbc_more_content;`.
