#!/usr/bin/env bash
# Rebuilds the Science Labs stage models from their Blender scripts, then optimises them for phones:
# dedup + weld + meshopt (quantised positions and normals). Needs Blender 4.x (with numpy) and Node.
# Usage: bash scripts/stage/build-assets.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT=src/science/stage/models; TMP=$(mktemp -d)
GT="npx -y @gltf-transform/cli@4"
for name in dynamics_car; do
  blender -b --factory-startup -P "scripts/stage/$name.py" -- "$TMP/$name.glb" | grep EXPORTED
  $GT dedup "$TMP/$name.glb" "$TMP/a.glb" >/dev/null
  $GT weld "$TMP/a.glb" "$TMP/b.glb" >/dev/null
  $GT meshopt "$TMP/b.glb" "$OUT/${name//_/-}.glb" | tail -1
  $GT validate "$OUT/${name//_/-}.glb" | tail -3
done
rm -rf "$TMP"
