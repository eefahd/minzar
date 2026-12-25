#!/bin/bash
# Install the built Minzar.app and make it the default image viewer.
#
#   ./scripts/install-and-set-default.sh
#
# Re-run after any rebuild: replacing the bundle is enough, but re-registering
# keeps LaunchServices from serving a stale copy.
set -euo pipefail
cd "$(dirname "$0")/.."

BUILT="src-tauri/target/release/bundle/macos/Minzar.app"
DEST="/Applications/Minzar.app"
LSREGISTER=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister

[ -d "$BUILT" ] || { echo "Not built yet. Run: npm run tauri build"; exit 1; }

echo "→ Installing to $DEST"
rm -rf "$DEST"
cp -R "$BUILT" "$DEST"

# A locally built app is not quarantined, but strip the attribute if some tool
# added one, or Gatekeeper will refuse the first launch.
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true

echo "→ Registering with LaunchServices"
"$LSREGISTER" -f "$DEST"

echo "→ Setting as default viewer for image types"
swift scripts/set-default-viewer.swift "$DEST"

echo
echo "Done. Double-click any image, or use Open With → Minzar."
echo "To revert a type to Preview:"
echo "  swift scripts/set-default-viewer.swift /System/Applications/Preview.app public.jpeg"
