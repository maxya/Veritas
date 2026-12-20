#!/bin/sh
set -eu
cd /models
hash=921e4cf8686fdd993dcd081a5da5b6c365bfde1162e72b08d75ac75289920b1f
model=ggml-tiny.en.bin
if ! echo "$hash  $model" | sha256sum -c --status - 2>/dev/null; then
  tmp=$(mktemp)
  trap 'rm -f "$tmp"' EXIT
  curl --proto '=https' --proto-redir '=https' -fLsS --retry 2 \
    "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$model" -o "$tmp"
  echo "$hash  $tmp" | sha256sum -c -
  mv "$tmp" "$model"
fi
chmod 644 "$model"
echo "Verified $model"
