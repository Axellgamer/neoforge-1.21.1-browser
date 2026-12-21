#!/usr/bin/env bash
# Set up a Minecraft 1.21.1 + NeoForge 21.1.268 server with the mods of the
# IdeunClient aero build. Run on a machine with Java 21 and internet access:
#   bash setup-server.sh /path/to/server
# Mods are fetched from Modrinth (public API, no key). Mods that are not on
# Modrinth for 1.21.1 NeoForge are listed at the end for manual download.
set -euo pipefail
DIR="${1:-$PWD/neoforge-server}"
NEO="21.1.268"
MC="1.21.1"
mkdir -p "$DIR/mods"
cd "$DIR"

if [ ! -f neoforge-${NEO}-installer.jar ]; then
  curl -fL -o neoforge-${NEO}-installer.jar \
    "https://maven.neoforged.net/releases/net/neoforged/neoforge/${NEO}/neoforge-${NEO}-installer.jar"
fi
if [ ! -f run.sh ]; then
  java -jar neoforge-${NEO}-installer.jar --installServer
fi

python3 - "$DIR/mods" <<'PY'
import json, sys, urllib.request, urllib.parse, os
mods = os.path.join(sys.argv[1])
# slug -> version_number expected on the server (latest 1.21.1 NeoForge file on/before 2026-12-15)
want = {
 'lithium': 'mc1.21.1-0.15.4-neoforge',
 'create': '6.0.10+mc1.21.1',
 'veil': '4.5.3',
 'sable': '2.0.6+mc1.21.1',
 'create-aeronautics': '1.3.3+mc1.21.1',
 'rpl': '2.1.2',
 'create-big-cannons': '5.11.7',
 'create-propulsion-simulated': '2.1',
 'create-connected': '1.3.4-mc1.21.1',
 'create-big-cannons-advanced-technologies': '0.1.4c-1.21.1',
 'create-warnautics': '1.1',
 'create-aeroworks': '1.5.0+mc1.21.1',
 'copycats': '3.0.11+mc.1.21.1-neoforge',
}
filt = 'loaders=' + urllib.parse.quote('["neoforge"]') + '&game_versions=' + urllib.parse.quote('["1.21.1"]')
for slug, ver in want.items():
    url = f'https://api.modrinth.com/v2/project/{slug}/version?{filt}'
    req = urllib.request.Request(url, headers={'User-Agent': 'ideun-server-pack/1.0'})
    vs = json.load(urllib.request.urlopen(req, timeout=60))
    pick = next((v for v in vs if v['version_number'] == ver), vs[0] if vs else None)
    if not pick:
        print('MISSING', slug); continue
    f = pick['files'][0]
    out = os.path.join(mods, f['filename'])
    if not os.path.exists(out):
        print('download', f['filename'], pick['version_number'])
        r = urllib.request.Request(f['url'], headers={'User-Agent': 'ideun-server-pack/1.0'})
        open(out, 'wb').write(urllib.request.urlopen(r, timeout=180).read())
    else:
        print('have', f['filename'])
PY

cat <<'EOF'

Manual mods still needed in ./mods (not on Modrinth for 1.21.1 NeoForge):
  - Flywheel 1.0.x (NeoForge 1.21.1)      - Ponder 1.x (NeoForge 1.21.1)
  - Create Simulated (mod id: simulated)  - Create Offroad (mod id: offroad)
  - CBC Modern Warfare (mod id: cbcmodernwarfare)
Check the versions in the client: Multiplayer > Mods menu lists the mod names.
Exact client versions for these five are not verifiable from the HTML.
A mod version mismatch can make the client and server registries differ.

Start the server:  java -Xmx4G -jar neoforge-${NEO}-installer.jar --nogui   (or ./run.sh)
server.properties:  online-mode=false   (IdeunClient joins offline / via Wisp)
Port 25565/tcp must be reachable from the Wisp relay you use.
EOF
