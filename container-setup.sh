#!/bin/sh
set -eu
cd "$(dirname "$0")"
case "${VERITAS_RESEARCH:-0}" in
  0|1) ;;
  *) echo 'VERITAS_RESEARCH must be 0 or 1' >&2; exit 2 ;;
esac
receipt=web/assets/.verified
# Retain verification of installed research files even on a basic restart.
research=${VERITAS_RESEARCH:-0}
if [ -s "$receipt" ] && grep -q 'lipread_ctc.int8.onnx$' "$receipt"; then
  research=1
fi
set -- web/assets/face.task web/assets/vision_bundle.mjs \
  web/assets/wasm/vision_wasm_internal.js web/assets/wasm/vision_wasm_internal.wasm \
  web/assets/wasm/vision_wasm_nosimd_internal.js web/assets/wasm/vision_wasm_nosimd_internal.wasm
if [ "$research" = 1 ]; then
  set -- "$@" web/assets/blaze.tflite web/assets/tokens.json web/assets/lipread_ctc.int8.onnx \
    web/assets/ort.wasm.min.mjs web/assets/ort-wasm-simd-threaded.mjs web/assets/ort-wasm-simd-threaded.wasm
fi
if [ -s "$receipt" ] && current=$(sha256sum setup.sh "$@" 2>/dev/null) && [ "$current" = "$(cat "$receipt")" ]; then
  echo 'Using verified local assets'
else
  if [ "$research" = 1 ]; then sh setup.sh --research; else sh setup.sh; fi
  sha256sum setup.sh "$@" > "$receipt.tmp"
  mv "$receipt.tmp" "$receipt"
fi
# npm tarballs can contain 0640 files. Both consumers run as unrelated UIDs.
chmod 755 web/assets web/assets/wasm
chmod 644 "$@"
