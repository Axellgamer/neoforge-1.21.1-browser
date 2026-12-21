#!/usr/bin/env bash
# Clone the public mod sources we could find into vendor/ (gitignored).
# Usage: bash get-mod-sources.sh
# Tries the pinned tag first. If that tag does not exist, it clones the
# default branch instead and writes the commit SHA to vendor/COMMITS.txt.
set -u
here="$(cd "$(dirname "$0")" && pwd)"
vendor="$here/vendor"; mkdir -p "$vendor"
log="$vendor/COMMITS.txt"; : > "$log"
# name|repo|pinned tag (may be empty)
MODS=(
 "lithium|https://github.com/caffeinemc/lithium-fabric|mc1.21.1-0.15.4-neoforge"
 "flywheel|https://github.com/Creators-of-Create/Flywheel|"
 "ponder|https://github.com/Creators-of-Create/Ponder|"
 "create|https://github.com/Creators-of-Create/Create|mc1.21.1-6.0.10"
 "veil|https://github.com/FoundryMC/Veil|4.5.3"
 "sable|https://github.com/ryanhcode/sable|v2.0.6"
 "simulated-project|https://github.com/Creators-of-Aeronautics/Simulated-Project|"
 "ritchiesprojectilelib|https://github.com/Wagers-of-Industrial-Warfare/RitchiesProjectileLib|2.1.2"
 "createbigcannons|https://github.com/Cannoneers-of-Create/CreateBigCannons|5.11.7"
 "createpropulsion|https://github.com/Propulsion-Team/create-propulsion-simulated|2.1"
 "create_connected|https://github.com/hlysine/create_connected|1.3.4-mc1.21.1"
 "create-warnautics|https://github.com/ssbaxys/create-warnautics|1.1"
 "copycats|https://github.com/copycats-plus/copycats|"
)
for row in "${MODS[@]}"; do
  IFS='|' read -r name repo tag <<< "$row"
  dir="$vendor/$name"; [ -d "$dir" ] && rm -rf "$dir"
  if [ -n "$tag" ] && git clone --quiet --depth 1 --branch "$tag" "$repo" "$dir" 2>/dev/null; then
    ref="$tag"
  else
    git clone --quiet --depth 1 "$repo" "$dir" 2>/dev/null || { echo "$name|$repo|CLONE FAILED" >> "$log"; echo "FAIL $name"; continue; }
    if [ -n "$tag" ]; then ref="default branch (tag $tag not found)"; else ref="default branch"; fi
  fi
  sha="$(git -C "$dir" rev-parse HEAD)"
  echo "$name|$repo|$ref|$sha" >> "$log"; echo "ok   $name $ref $sha"
done
echo "Log written to $log"
echo "Not included (no public repo found): Create Offroad, CBC Modern Warfare, CBC Advanced Technologies, Create Aeroworks."
