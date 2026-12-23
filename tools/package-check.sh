#!/bin/sh
# Use fresh destinations so an old artifact cannot satisfy this check.
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
docker build --target release --output "type=local,dest=$work/first" .
docker build --target release --no-cache --output "type=local,dest=$work/second" .
(cd "$work/first" && sha256sum -c SHA256SUMS)
cmp "$work/first/veritas-source.tar.gz" "$work/second/veritas-source.tar.gz"
tar -tzf "$work/first/veritas-source.tar.gz" > "$work/actual"
sed 's,^,veritas/,' release/files > "$work/expected"
diff -u "$work/expected" "$work/actual"
tar -xzf "$work/first/veritas-source.tar.gz" -C "$work"
while read -r path; do
  test -f "$work/veritas/$path" && test ! -L "$work/veritas/$path" || exit 1
  cmp "$path" "$work/veritas/$path"
done < release/files
docker compose -f "$work/veritas/compose.yaml" --profile bench --profile audio config -q
cat "$work/first/SHA256SUMS"
