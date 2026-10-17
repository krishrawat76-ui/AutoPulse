#!/usr/bin/env bash
# The x-ray car models the dashboard loads (v4 bug B6): meshopt-compressed copies of the originals in
# ../blender/out/<type>.glb (what `blender ... convert_models.py -- blender/out` writes; git-ignored there,
# the originals are also in git history). One quantization grid for the whole car (--quantization-volume scene)
# so the body's parts keep one shared transform for the silhouette; positions at 14 bits (~0.3 mm on a car).
# The loader dequantizes positions once (src/stage/carModel.js). Check afterwards:
#   node scripts/check-paint-alignment.mjs
# Usage (from frontend/): scripts/build-xray.sh [car_type ...]
set -euo pipefail
cd "$(dirname "$0")/.."
types=("$@"); [ ${#types[@]} -eq 0 ] && types=(hatchback sedan suv pickup coupe)
for t in "${types[@]}"; do
  npx --yes @gltf-transform/cli@4.2.1 meshopt "../blender/out/$t.glb" "public/models/$t.glb" --quantization-volume scene 2>/dev/null | grep "→" || true
done
