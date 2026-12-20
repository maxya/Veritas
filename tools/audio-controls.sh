#!/bin/sh
# Run inside the audio container with its verified model volume.
set -eu
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
reject() {
  label=$1
  expected=$2
  shift 2
  ffmpeg -nostdin -v error -f lavfi -i color=size=64x64 "$@" \
    -t 2 -threads 1 -c:v libvpx -c:a libopus "$dir/$label.webm"
  if veritas-audio < "$dir/$label.webm" > "$dir/output" 2> "$dir/error"; then
    echo "Unexpected prediction on $label" >&2
    exit 1
  fi
  test ! -s "$dir/output"
  grep -Fq "$expected" "$dir/error"
  echo "Rejected $label"
}
reject missing "no decodable audio"
reject silence "silence or steady tone" -f lavfi -i anullsrc
reject tone "silence or steady tone" -f lavfi -i sine=f=500
