#!/bin/zsh
# Build the web app and wrap it in a native macOS bundle: dist/AnatomyLab.app
# Usage: tools/package_mac.sh [--install]   (--install copies the app to ~/Applications)
set -euo pipefail
ROOT=${0:A:h:h}
APP="$ROOT/dist/AnatomyLab.app"
BUILD="$ROOT/build/mac"

npm --prefix "$ROOT/app" run build

rm -rf "$APP" "$BUILD"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$BUILD/AppIcon.iconset"

swiftc -O -target arm64-apple-macos13 -o "$APP/Contents/MacOS/AnatomyLab" "$ROOT/macos/main.swift" \
  -framework Cocoa -framework WebKit -framework UniformTypeIdentifiers

swift "$ROOT/macos/make_icon.swift" "$BUILD/icon_1024.png"
for s in 16 32 128 256 512; do
  sips -z $s $s "$BUILD/icon_1024.png" --out "$BUILD/AppIcon.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) "$BUILD/icon_1024.png" --out "$BUILD/AppIcon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$BUILD/AppIcon.iconset" -o "$APP/Contents/Resources/AppIcon.icns"

cp -R "$ROOT/app/dist" "$APP/Contents/Resources/web"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>AnatomyLab</string>
  <key>CFBundleDisplayName</key><string>AnatomyLab</string>
  <key>CFBundleIdentifier</key><string>local.anatomylab</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleExecutable</key><string>AnatomyLab</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.education</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSHumanReadableCopyright</key><string>Models: Z-Anatomy (CC BY-SA 4.0), BodyParts3D © DBCLS (CC BY-SA 2.1 JP)</string>
</dict>
</plist>
PLIST

codesign --force --deep --sign - "$APP"
echo "built $APP ($(du -sh "$APP" | cut -f1))"

if [[ "${1:-}" == "--install" ]]; then
  mkdir -p "$HOME/Applications"
  rm -rf "$HOME/Applications/AnatomyLab.app"
  cp -R "$APP" "$HOME/Applications/AnatomyLab.app"
  echo "installed to ~/Applications/AnatomyLab.app"
fi
