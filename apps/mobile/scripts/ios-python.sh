#!/usr/bin/env bash
# Vendors the embedded Python for the iOS build (local API mode). Run it before `pod install` / building in Xcode:
#
#   PYTHON_APPLE_SUPPORT_URL=<zip url> scripts/ios-python.sh
#
# PYTHON_APPLE_SUPPORT_URL is the release archive (.tar.gz or .zip) of the CPython iOS support package for
# Python 3.13+ (it contains Python.xcframework). The exact URL is listed in the local THIRD_PARTY_NOTICES.md.
# It is needed only while ios/Python/Python.xcframework is missing.
#
# Scrapy needs native packages that have no iOS build on PyPI: scripts/ios-python-native.sh compiles them once
# (needs Rust, see there) and this script reuses the result. Without Rust the app gets no Scrapy and the worker
# uses its built-in fetcher.
#
# Result (all git-ignored):
#   ios/Python/Python.xcframework      the interpreter and the standard library
#   ios/Python/app_packages.iphoneos/  the worker's dependencies with Scrapy, for the iPhone
#   ios/Python/app_packages/           the pure-Python ones only: the simulator, and the iPhone without Scrapy
#   ios/Python/app/                    the jobbuddy_scraper package
# Then run scripts/ios-python-xcode.rb once to wire the Xcode project (see CODE_GUIDE.md).
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
scraper="$(cd "$here/../scraper" && pwd)"
out="$here/ios/Python"

if [ ! -d "$out/Python.xcframework" ] && [ -z "${PYTHON_APPLE_SUPPORT_URL:-}" ]; then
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

# Python's own tests, editor, installer and windows: about 45 MB that an app cannot use
stdlib="$(ls -d "$out/Python.xcframework/lib"/python3.*)"
(cd "$stdlib" && rm -rf test idlelib turtledemo tkinter turtle.py ensurepip venv pydoc_data)
for slice in "$out/Python.xcframework"/ios-*/lib-*/python3.*/lib-dynload; do
  rm -f "$slice"/_test*.so "$slice"/_ctypes_test*.so "$slice"/_xxtestfuzz*.so "$slice"/xxlimited*.so "$slice"/xxsubtype*.so
done

# tidy <folder>: drops what the app never reads, and the parts of the packages that the worker never loads
tidy() {
  rm -rf "$1/bin"
  find "$1" \( -name '*.dist-info' -o -name '__pycache__' \) -type d -prune -exec rm -rf {} +
  python3 - "$1" "$scraper/constraints/unused.txt" <<'PY'
import pathlib, shutil, sys
root = pathlib.Path(sys.argv[1])
for line in open(sys.argv[2], encoding='utf-8'):
    path = line.strip()
    if not path or path.startswith('#'):
        continue
    for found in list(root.glob(path)):
        if found.is_dir():
            shutil.rmtree(found)
        elif found.exists():
            found.unlink()
PY
}

# certifi supplies the CA bundle (iOS Python has no system one); the bridge points SSL_CERT_FILE at it.
rm -rf "$out/app_packages"
python3 -m pip install --quiet --disable-pip-version-check --no-compile --target "$out/app_packages" \
  -r "$scraper/requirements-base.txt" certifi
if find "$out/app_packages" -name '*.so' | grep -q .; then
  echo "✖ A dependency in requirements-base.txt ships native code; only pure-Python packages belong there." >&2
  exit 1
fi
tidy "$out/app_packages"

wheels="$here/ios/python-build/wheels"
version="$(basename "$(ls -d "$out/Python.xcframework/ios-arm64/include"/python3.*)")" # python3.14
version="${version#python}"
missing=""
for package in cffi cryptography lxml zope.interface; do
  pinned="$(sed -n "s/^$package==//p" "$scraper/constraints/ios.txt")"
  ls "$wheels/${package/./_}-$pinned-cp${version/./}-"*_iphoneos.whl >/dev/null 2>&1 || missing="$missing $package"
done
rm -rf "$out/app_packages.iphoneos"
if [ -n "$missing" ] && ! command -v cargo >/dev/null; then
  echo "⚠ No Scrapy in this iPhone build: Rust is needed once to compile$missing (see scripts/ios-python-native.sh)."
else
  [ -z "$missing" ] || "$here/scripts/ios-python-native.sh"
  python3 -m pip install --quiet --disable-pip-version-check --no-compile --target "$out/app_packages.iphoneos" \
    --platform ios_13_0_arm64_iphoneos --python-version "$version" --implementation cp --only-binary=:all: \
    -c "$scraper/constraints/ios.txt" -r "$scraper/requirements.txt" certifi "$wheels"/*.whl
  tidy "$out/app_packages.iphoneos"
fi

rm -rf "$out/app"
mkdir -p "$out/app"
cp -R "$scraper/jobbuddy_scraper" "$out/app/jobbuddy_scraper"
find "$out/app" -name '__pycache__' -type d -prune -exec rm -rf {} +
find "$out/app" -type d -name tests -prune -exec rm -rf {} +

echo "✔ Python vendored in ios/Python. Next: ruby scripts/ios-python-xcode.rb (once), cd ios && pod install."
