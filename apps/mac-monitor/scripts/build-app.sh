#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_NAME="MacMonitor"
BUNDLE_ID="com.kch.mac-monitor"
BUILD_ROOT="${APP_DIR}/build"
APP_BUNDLE="${BUILD_ROOT}/${APP_NAME}.app"
INSTALL=false
OPEN_APP=false

for arg in "$@"; do
  case "$arg" in
    --install)
      INSTALL=true
      ;;
    --open)
      OPEN_APP=true
      ;;
    *)
      echo "Unknown argument: $arg" >&2
      echo "Usage: $0 [--install] [--open]" >&2
      exit 1
      ;;
  esac
done

echo "Building ${APP_NAME} (release)..."
cd "${APP_DIR}"
swift build -c release

BIN_PATH="$(swift build -c release --show-bin-path)/${APP_NAME}"
if [[ ! -x "${BIN_PATH}" ]]; then
  echo "Expected release binary at ${BIN_PATH}" >&2
  exit 1
fi

echo "Packaging ${APP_BUNDLE}..."
rm -rf "${APP_BUNDLE}"
mkdir -p "${APP_BUNDLE}/Contents/MacOS" "${APP_BUNDLE}/Contents/Resources"
cp "${BIN_PATH}" "${APP_BUNDLE}/Contents/MacOS/${APP_NAME}"
chmod +x "${APP_BUNDLE}/Contents/MacOS/${APP_NAME}"

ICONSET_DIR="${BUILD_ROOT}/AppIcon.iconset"
rm -rf "${ICONSET_DIR}"
swift "${APP_DIR}/scripts/generate-icon.swift" "${ICONSET_DIR}"
iconutil -c icns "${ICONSET_DIR}" -o "${APP_BUNDLE}/Contents/Resources/AppIcon.icns"
rm -rf "${ICONSET_DIR}"

cat > "${APP_BUNDLE}/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleExecutable</key>
  <string>${APP_NAME}</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>${BUNDLE_ID}</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>${APP_NAME}</string>
  <key>CFBundleDisplayName</key>
  <string>${APP_NAME}</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>0.1.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSMinimumSystemVersion</key>
  <string>14.0</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
EOF

echo "Ad-hoc signing ${APP_BUNDLE}..."
codesign --force --deep --sign - "${APP_BUNDLE}"

TARGET_APP="${APP_BUNDLE}"
if [[ "${INSTALL}" == "true" ]]; then
  echo "Installing to /Applications/${APP_NAME}.app..."
  rm -rf "/Applications/${APP_NAME}.app"
  cp -R "${APP_BUNDLE}" "/Applications/${APP_NAME}.app"
  TARGET_APP="/Applications/${APP_NAME}.app"
fi

echo "Built: ${TARGET_APP}"

if [[ "${OPEN_APP}" == "true" ]]; then
  echo "Launching ${TARGET_APP}..."
  pkill -x "${APP_NAME}" 2>/dev/null || true
  open "${TARGET_APP}"
fi
