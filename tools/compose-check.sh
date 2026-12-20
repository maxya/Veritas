#!/bin/sh
# Offline configuration and installer lifecycle tests. No daemon needed.
set -eu
cd "$(dirname "$0")/.."
docker compose --profile bench config -q
VERITAS_RESEARCH=1 docker compose --profile bench --profile audio config --format json | node -e '
const assert = require("node:assert/strict");
const {app,assets,bench,audio} = JSON.parse(require("fs").readFileSync(0)).services;
assert.equal(app.ports.length,1);
assert.equal(app.ports[0].host_ip,"127.0.0.1");
assert.equal(app.ports[0].published,"8787");
assert.equal(bench.network_mode,"none");
assert.equal(audio.network_mode,"none");
assert.equal(audio.read_only,true);
assert.equal(audio.volumes.length,1);
assert.ok(audio.volumes.some(v=>v.source==="audio-models" && v.read_only));
assert.equal(String(assets.environment.VERITAS_RESEARCH),"1");
for (const service of [app,bench]) {
  assert.equal(service.depends_on.assets.condition,"service_completed_successfully");
  assert.ok(service.volumes.some(v=>v.source==="models" && v.read_only));
}
'
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
cp container-setup.sh "$dir"
cd "$dir"
cat > setup.sh <<'STUB'
set -eu
echo install >> calls
mkdir -p web/assets/wasm
cd web/assets
echo original > face.task
touch vision_bundle.mjs
for name in vision_wasm_internal vision_wasm_nosimd_internal; do touch "wasm/$name.js" "wasm/$name.wasm"; done
chmod 640 vision_bundle.mjs wasm/*
if [ "${1:-}" = --research ]; then
  echo valid > tokens.json
  touch blaze.tflite tokens.json lipread_ctc.int8.onnx ort.wasm.min.mjs \
    ort-wasm-simd-threaded.mjs ort-wasm-simd-threaded.wasm
fi
STUB
check_readable() {
  test -z "$(find web/assets/vision_bundle.mjs web/assets/wasm -type f ! -perm -004 -print)"
}
export VERITAS_RESEARCH=0
sh container-setup.sh
check_readable
chmod 640 web/assets/vision_bundle.mjs web/assets/wasm/*
sh container-setup.sh
check_readable
test "$(wc -l < calls)" -eq 1
echo broken > web/assets/face.task
sh container-setup.sh
test "$(wc -l < calls)" -eq 2
VERITAS_RESEARCH=1 sh container-setup.sh
VERITAS_RESEARCH=1 sh container-setup.sh
sh container-setup.sh
test "$(wc -l < calls)" -eq 3
chmod 640 web/assets/vision_bundle.mjs web/assets/wasm/*
sh container-setup.sh
check_readable
test "$(wc -l < calls)" -eq 3
echo corrupt > web/assets/tokens.json
sh container-setup.sh
test "$(wc -l < calls)" -eq 4
echo "Compose policy and simulated asset cache checks passed"
