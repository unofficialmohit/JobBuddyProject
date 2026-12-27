#!/usr/bin/env bash
# Vendors the embedded Python for the iOS build (local API mode). Run it before `pod install` / building in Xcode:
#
#   PYTHON_APPLE_SUPPORT_URL=<zip url> scripts/ios-python.sh
#
# PYTHON_APPLE_SUPPORT_URL is the release archive (.tar.gz or .zip) of the CPython iOS support package for
# Python 3.13+ (it contains Python.xcframework). The exact URL is listed in the local THIRD_PARTY_NOTICES.md.
#
# Result (all git-ignored):
#   ios/Python/Python.xcframework   the interpreter and the standard library
#   ios/Python/app_packages/        pure-Python dependencies (apps/scraper/requirements.txt)
#   ios/Python/app/                 the jobbuddy_scraper package
# Then run scripts/ios-python-xcode.rb once to wire the Xcode project (see CODE_GUIDE.md).
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
scraper="$(cd "$here/../scraper" && pwd)"
out="$here/ios/Python"

if [ -z "${PYTHON_APPLE_SUPPORT_URL:-}" ]; then
  echo "✖ Set PYTHON_APPLE_SUPPORT_URL (see THIRD_PARTY_NOTICES.md)." >&2
  exit 1
fi
[ -d "$scraper/jobbuddy_scraper" ] || { echo "✖ $scraper/jobbuddy_scraper is missing." >&2; exit 1; }

mkdir -p "$out"
if [ ! -d "$out/Python.xcframework" ]; then
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  echo "Downloading the Python support XCFramework…"
  curl -fsSL --retry 3 -o "$tmp/support.zip" "$PYTHON_APPLE_SUPPORT_URL"
  mkdir "$tmp/x"
  case "$PYTHON_APPLE_SUPPORT_URL" in
    *.zip) unzip -q "$tmp/support.zip" -d "$tmp/x" ;;
    *) tar -xzf "$tmp/support.zip" -C "$tmp/x" ;;
  esac
  rm -f "$tmp/support.zip"
  found="$(find "$tmp/x" -maxdepth 3 -name Python.xcframework -type d | head -n 1)"
  [ -n "$found" ] || { echo "✖ Python.xcframework not found in the download." >&2; exit 1; }
  cp -R "$found" "$out/Python.xcframework"
else
  echo "Python.xcframework already vendored (delete ios/Python to refresh)."
fi

# certifi supplies the CA bundle (iOS Python has no system one); the bridge points SSL_CERT_FILE at it.
# Pure-Python dependencies only (requirements-base.txt): Scrapy needs lxml, which has no iOS build yet, so the
# iPhone worker crawls with its urllib fetcher (jobbuddy_scraper/crawler.py falls back on its own).
rm -rf "$out/app_packages"
python3 -m pip install --quiet --disable-pip-version-check --no-compile --target "$out/app_packages" \
  -r "$scraper/requirements-base.txt" certifi
if find "$out/app_packages" -name '*.so' | grep -q .; then
  echo "✖ A dependency ships native code; only pure-Python packages are supported here." >&2
  exit 1
fi

rm -rf "$out/app_packages/bin" "$out/app_packages/__pycache__"
find "$out/app_packages" -name '*.dist-info' -type d -prune -exec rm -rf {} +
find "$out/app_packages" -name '__pycache__' -type d -prune -exec rm -rf {} +

rm -rf "$out/app"
mkdir -p "$out/app"
cp -R "$scraper/jobbuddy_scraper" "$out/app/jobbuddy_scraper"
find "$out/app" -name '__pycache__' -type d -prune -exec rm -rf {} +
find "$out/app" -type d -name tests -prune -exec rm -rf {} +

echo "✔ Python vendored in ios/Python. Next: ruby scripts/ios-python-xcode.rb (once), cd ios && pod install."
