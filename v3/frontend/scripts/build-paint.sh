#!/usr/bin/env bash
# Painted models for the launch intro (TorqueTwin v4, spec 02 §5):
#   1. blender/convert_models.py --paint exports each car painted, aligned with its x-ray model, into a scratch dir
#      (the raw sources and the uncompressed exports never enter public/: Vite would ship them);
#   2. gltf-transform compresses each one (meshopt geometry, WebP textures at 1024 px) into public/models/paint/,
#      keeping the node tree (wheel hubs tyre_fl/fr/rl/rr, lamps light_front_l/r) so the intro can find them;
#   3. fails if a car is over the 6 MB budget.
# Usage (from frontend/): scripts/build-paint.sh [car_type ...]      Needs blender on PATH and the sources in
# ../blender/source/ (see convert_models.py). Then: node scripts/check-paint-alignment.mjs
set -euo pipefail
cd "$(dirname "$0")/.."
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
blender -b --factory-startup --disable-autoexec -P ../blender/convert_models.py -- "$TMP" --paint "$@" | grep -E "painted|Error|error" || true
mkdir -p public/models/paint
status=0
for f in "$TMP"/paint/*.glb; do
  t=$(basename "$f")
  npx --yes @gltf-transform/cli@4.2.1 optimize "$f" "public/models/paint/$t" \
    --compress meshopt --texture-compress webp --texture-size 1024 --join false --flatten false --simplify false >/dev/null
  size=$(wc -c < "public/models/paint/$t")
  printf '%-14s %6.2f MB\n' "$t" "$(echo "$size / 1000000" | bc -l)"
  if [ "$size" -gt 6000000 ]; then echo "  over the 6 MB budget"; status=1; fi
done
exit $status
