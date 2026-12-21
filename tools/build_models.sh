#!/bin/zsh
# Optimize raw per-system GLBs into app/public/models (meshopt-compressed, simplified, names preserved).
set -e
cd "$(dirname $0)/.."
mkdir -p app/public/models
node tools/prep_raw.mjs
for f in build/prep/*.glb; do
  n=$(basename $f .glb)
  err=0.0008; lock=false
  [[ $n == regions || $n == joints ]] && lock=true
  [[ $n == insertions ]] && err=0.002
  npx --prefix app gltf-transform optimize $f app/public/models/$n.glb \
    --join false --instance false --flatten false --palette false \
    --compress meshopt --simplify true --simplify-ratio 0 --simplify-error $err --simplify-lock-border $lock \
    --texture-compress false 2>&1 | grep -E "info:|error" || true
done
