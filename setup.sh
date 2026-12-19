#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p web/assets
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
verify() {
 if command -v sha256sum >/dev/null 2>&1; then
  sha256sum -c -
 else
  shasum -a 256 -c -
 fi
}
fetch() {
 echo "Checking $1"
 if [ -f "$1" ] && echo "$2  $1" | verify >/dev/null 2>&1; then return; fi
 curl --proto '=https' --proto-redir '=https' -fLsS --retry 2 "$3" -o "$tmp/in"
 echo "$2  $tmp/in" | verify
 mv "$tmp/in" "$1"
}
cd web/assets
fetch "$tmp/v" 22394f64b4ad92d1e97a586ea08002d73735a390b726af40beac9bb3b0cc6563 https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.22-rc.20250304.tgz
tar xzf "$tmp/v" --strip-components=1 package/vision_bundle.mjs package/wasm
mp=https://storage.googleapis.com/mediapipe-models
fetch face.task 64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff "$mp/face_landmarker/face_landmarker/float16/1/face_landmarker.task"
if [ "${1:-}" = --research ]; then
 echo "Installing noncommercial research model. See THIRD_PARTY.md."
 fetch blaze.tflite b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f "$mp/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite"
 fetch "$tmp/o" 0b8707d7efab9a2bea63564d66cad79e897cfd0bd627e5ae000488ffc1c45c7d https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.23.2.tgz
 tar xzf "$tmp/o" --strip-components=2 package/dist/ort.wasm.min.js package/dist/ort.wasm.min.mjs package/dist/ort-wasm-simd-threaded.mjs package/dist/ort-wasm-simd-threaded.wasm
 hf=https://huggingface.co/eschmechel/auto-avsr-lrs3-vsr-int8-onnx/resolve/main
 fetch tokens.json 97f0f20cfebadaf51f7cdb9e7a26835fa0fbd6a956701434e899a4f9934d979c "$hf/tokens.json"
 fetch lipread_ctc.int8.onnx da02d72ee472eb3d7d50f7dd309bfe81973acb4cac8bb770dd86aa97872f195b "$hf/lipread_ctc.int8.onnx"
fi
