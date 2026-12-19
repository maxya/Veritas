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
receipt=web/assets/.verified
if [ -s "$receipt" ] && { [ "$#" = 0 ] || grep -q 'lipread_ctc.int8.onnx$' "$receipt"; } &&
   sha256sum -c "$receipt" >/dev/null 2>&1; then
  echo 'Using verified local assets'
  exit 0
fi
sh setup.sh "$@"
# List only files installed by setup. Never bless stray files in the volume.
set -- setup.sh web/assets/face.task web/assets/vision_bundle.mjs web/assets/wasm/*
if [ "${VERITAS_RESEARCH:-0}" = 1 ]; then
  set -- "$@" web/assets/blaze.tflite web/assets/tokens.json web/assets/lipread_ctc.int8.onnx \
    web/assets/ort.wasm.min.mjs web/assets/ort-wasm-simd-threaded.mjs web/assets/ort-wasm-simd-threaded.wasm
fi
sha256sum "$@" > "$receipt.tmp"
mv "$receipt.tmp" "$receipt"
