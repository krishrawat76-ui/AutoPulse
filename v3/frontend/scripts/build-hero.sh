#!/usr/bin/env bash
# The ignition intro's hero coupe (spec 5D add-on 4, route A): coupe.glb with its lamp zone rebuilt round lamp kit v2.
#   1. scripts/model/lamp_outline.py traces the kit's masks into public/intro/lamp/lamp-outline.json;
#   2. scripts/model/reshape_coupe_lamps.py (headless Blender) rebuilds the lamp zone: the brow, the recess, the lamp
#      face, the rim and the glass, the old lamp parts gone; it writes the outlines it placed (the opening is cut at
#      load time from them, imageLamps.js);
#   3. gltf-transform compresses its geometry (meshopt; the textures are already the WebP ones coupe.glb carries:
#      re-encoding them failed in sharp here) into public/models/paint/coupe-hero.glb,
#      next to coupe-hero.json (the outlines and back planes), and fails over 4 MB.
# Usage (from frontend/): scripts/build-hero.sh     Needs Blender (BLENDER=<path>, else blender on PATH) and the repo's
# .venv (numpy, scipy, Pillow).
set -euo pipefail
cd "$(dirname "$0")/.."
BLENDER=${BLENDER:-blender}
PY=../.venv/Scripts/python.exe; [ -x "$PY" ] || PY=../.venv/bin/python
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
"$PY" -I scripts/model/lamp_outline.py
"$BLENDER" -b --factory-startup --disable-autoexec -P scripts/model/reshape_coupe_lamps.py -- \
  public/models/paint/coupe.glb "$TMP/coupe-hero.glb" --report public/models/paint/coupe-hero.json | grep -E "\[reshape\]|Error|error" || true
# (--prune-attributes false: the lamp faces' UVs carry the kit image at runtime, though no texture in the file uses them)
npx --yes @gltf-transform/cli@4.2.1 optimize "$TMP/coupe-hero.glb" public/models/paint/coupe-hero.glb \
  --compress meshopt --texture-compress false --join false --flatten false --simplify false --prune-attributes false >/dev/null
size=$(wc -c < public/models/paint/coupe-hero.glb)
awk -v s="$size" 'BEGIN { printf "coupe-hero.glb %6.2f MB\n", s / 1e6 }'
[ "$size" -le 4000000 ] || { echo "  over the 4 MB budget"; exit 1; }
