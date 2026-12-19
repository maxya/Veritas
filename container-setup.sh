#!/bin/sh
set -eu
# Cache only checked files in this installation's volume. A setup change
# invalidates the receipt. Never put the downloaded files in an image layer.
cd "$(dirname "$0")"
case "${VERITAS_RESEARCH:-0}" in
  0) set -- ;;
  1) set -- --research ;;
  *) echo 'VERITAS_RESEARCH must be 0 or 1' >&2; exit 2 ;;
esac
# The pinned MediaPipe archive ships root-owned 0640 files. Both
# consumers mount this volume read-only under unrelated non-root IDs.
# Repair old volumes too, since content checksums do not cover modes.
grant_runtime_read() {
  chmod a+rx web/assets web/assets/wasm
  chmod a+r web/assets/vision_bundle.mjs web/assets/face.task web/assets/wasm/*.js web/assets/wasm/*.wasm
  for asset in blaze.tflite tokens.json lipread_ctc.int8.onnx ort.wasm.min.mjs ort-wasm-simd-threaded.mjs ort-wasm-simd-threaded.wasm; do
    if [ -f "web/assets/$asset" ]; then chmod a+r "web/assets/$asset"; fi
  done
}
receipt=web/assets/.verified
if [ -s "$receipt" ] && { [ "$#" = 0 ] || grep -q 'lipread_ctc.int8.onnx$' "$receipt"; } &&
   sha256sum -c "$receipt" >/dev/null 2>&1; then
  grant_runtime_read
  echo 'Using verified local assets'
  exit 0
fi
sh setup.sh "$@"
grant_runtime_read
# List only files installed by setup. Never bless stray files in the volume.
set -- setup.sh web/assets/face.task web/assets/vision_bundle.mjs web/assets/wasm/*
if [ "${VERITAS_RESEARCH:-0}" = 1 ]; then
  set -- "$@" web/assets/blaze.tflite web/assets/tokens.json web/assets/lipread_ctc.int8.onnx \
    web/assets/ort.wasm.min.mjs web/assets/ort-wasm-simd-threaded.mjs web/assets/ort-wasm-simd-threaded.wasm
fi
sha256sum "$@" > "$receipt.tmp"
mv "$receipt.tmp" "$receipt"
