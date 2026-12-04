#!/usr/bin/env bash
# Packs every executable from apps/web/release into <name>.tar.gz (.zip for Windows) with the license, notices
# and README; the executable inside is named pdf-proc-web(.exe). Usage: archive.sh [output dir]
set -euo pipefail
root=$(cd "$(dirname "$0")/../../.." && pwd)
# Resolve the output dir against the caller's directory, before changing it.
out=${1:-$root/artifacts}
mkdir -p "$out"
out=$(cd "$out" && pwd)
cd "$root/apps/web"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT

shopt -s nullglob
files=(release/pdf-proc-web*)
if [ ${#files[@]} -eq 0 ]; then
  echo "no executables in apps/web/release" >&2
  exit 1
fi
for f in "${files[@]}"; do
  base=$(basename "$f")
  name=${base%.exe}
  mkdir "$stage/$name"
  if [[ $base == *.exe ]]; then exe=pdf-proc-web.exe; else exe=pdf-proc-web; fi
  cp "$f" "$stage/$name/$exe"
  cp "$root/LICENSE" "$root/THIRD_PARTY_NOTICES.md" "$root/README.md" "$stage/$name/"
  if [[ $base == *.exe ]]; then
    (cd "$stage" && zip -qr "$out/$name.zip" "$name")
  else
    tar -C "$stage" -czf "$out/$name.tar.gz" "$name"
  fi
done
ls -la "$out"
