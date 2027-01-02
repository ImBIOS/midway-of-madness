#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p .build/lib
data=${MIDWAY_DATA:-../public/data}
inventory="$data/inventories.json"
if [[ ! -s "$inventory" ]]; then
    echo "Missing $inventory. Set MIDWAY_ALLOW_EMPTY=1 for a manual-only development build." >&2
    [[ ${MIDWAY_ALLOW_EMPTY:-0} == 1 ]] || exit 1
    inventory=.build/empty.json
    echo '{"generatedAt":"","matches":0,"heroes":{}}' > "$inventory"
fi
# Keep the binary self-contained. jq selects the fields used by Blood.
jq -ce --slurpfile sample "$inventory" -f snapshot.jq "$data/midway-data.json" > .build/data.json
bun ../scripts/desktop-builds.ts .build/data.json "$inventory" "$data/midway-data.json"
if grep -q '"#' .build/data.json; then
    echo "Snapshot contains a raw string delimiter" >&2
    exit 1
fi
{
    printf 'namespace midway\n\nfn snapshot() -> str { r#"'
    cat .build/data.json
    printf '"# }\n'
} > snapshot.blood
if [[ ${1:-} == --snapshot-only ]]; then exit 0; fi
# A distribution may ship only the versioned GTK runtime libraries.
for lib in gtk-3 gdk-3 gdk_pixbuf-2.0 gobject-2.0 glib-2.0; do
    path=$(ldconfig -p | awk -v so="lib$lib.so.0" '$1 == so && !found { print $NF; found=1 }')
    [[ -f "$path" ]] || { echo "Install lib$lib.so.0" >&2; exit 1; }
    ln -sf "$path" ".build/lib/lib$lib.so"
done
export LIBRARY_PATH="$PWD/.build/lib${LIBRARY_PATH:+:$LIBRARY_PATH}"
export BLOOD_CPU=generic
blood load .
blood check
blood lint
blood test
blood build --release -o .build/midway
.build/midway --summary
