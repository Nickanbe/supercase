#!/bin/sh
# Rebuild src/base, or the folder given, from the official Geist files in tools/geist.
# --locked: use only the exact tools in make_base.py.lock, and stop if their checksums don't match.
set -e
cd "$(dirname "$0")/.."
out="${1:-src/base}"
mkdir -p "$out"
run() { env -u PYTHONPATH PYTHONSAFEPATH=1 uv run -q --locked --script tools/make_base.py "$1" "$2"; }
run tools/geist/Geist-Regular.ttf "$out/sans" & one=$!
run tools/geist/GeistMono-Regular.ttf "$out/mono" & two=$!
wait $one
wait $two
