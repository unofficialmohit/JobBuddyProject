#!/usr/bin/env bash
# Compiles Scrapy's native Python packages for the iPhone (arm64): lxml (with its own libxml2 and libxslt),
# cryptography (with its own OpenSSL), cffi (with its own libffi) and zope.interface. PyPI has no iOS builds of
# them, except of cffi, and that one does not work on a real iPhone (see apps/scraper/constraints/ios.txt).
# scripts/ios-python.sh runs it when the wheels are missing; run it by hand after changing a version.
#
# Needs: ios/Python/Python.xcframework (scripts/ios-python.sh), Xcode, the same Python minor version as the
# framework on PATH (python3.14), and Rust with the iPhone target (https://rustup.rs, then
# `rustup target add aarch64-apple-ios`).
#
# Result (git-ignored): ios/python-build/wheels/*.whl. Versions: apps/scraper/constraints/ios.txt.
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
constraints="$here/../scraper/constraints/ios.txt"
slice="$here/ios/Python/Python.xcframework/ios-arm64"
build="$here/ios/python-build"
work="$build/work"
prefix="$work/prefix"

fail() { echo "✖ $*" >&2; exit 1; }
version() { sed -n "s/^$1==//p" "$constraints"; }

[ -d "$slice" ] || fail "ios/Python/Python.xcframework is missing: run scripts/ios-python.sh first."
py="$(basename "$(ls -d "$slice"/include/python3.*)")" # python3.14
python="$(command -v "$py")" || fail "$py is not on PATH (the build needs the same Python version as the app)."
command -v cargo >/dev/null || fail "Rust is missing: install it from https://rustup.rs, then run: rustup target add aarch64-apple-ios"
[ -d "$(rustc --print sysroot)/lib/rustlib/aarch64-apple-ios" ] || fail "Rust cannot build for the iPhone yet: rustup target add aarch64-apple-ios"

# name, version and sha256 of every source; libxml2 and libxslt are the versions lxml's own wheels are built with
LXML="$(version lxml)"; LXML_SHA=6cb01e7459e7a99d0e446ef323ec4e2c50549407d606756d1ed5f3e0dc82b8c6
CRYPTOGRAPHY="$(version cryptography)"; CRYPTOGRAPHY_SHA=1f763c5bcb70bd3edcf94ba085ea576de3e1f8ca77703b7c06838a67762d7483
ZOPE="$(version zope.interface)"; ZOPE_SHA=0b47b62e8d0d99b24bcdd32f4f2120425e5019c3bee2ad69a0e1d75737487a96
CFFI="$(version cffi)"; CFFI_SHA=dd31f52ea1086513bb9df30f8fcee9b8918323ae067a3d5b78bc826a000712be
LIBXML2=2.14.6; LIBXML2_SHA=7ce458a0affeb83f0b55f1f4f9e0e55735dbfc1a9de124ee86fb4a66b597203a
LIBXSLT=1.1.43; LIBXSLT_SHA=5a3d6b383ca5afc235b171118e90f5ff6aa27e9fea3303065231a6d403f0183a
# built for iOS by the project that also builds Python.xcframework, which contains the same releases
LIBFFI=3.4.7-2; LIBFFI_SHA=4b20898346fb5b0875f30596d98a62d418acc225ad0a518fdf440d8496ec6b71
OPENSSL=3.5.10-1; OPENSSL_SHA=79635211e1ae8265d73fd1aa0dc2386bcb8d4779b1f67b742c33e7404f7067c3

# fetch <url> <sha256>: downloads into ios/python-build/downloads (resuming a broken download) and checks the hash
fetch() {
  local file="$build/downloads/${1##*/}" i
  for i in 1 2 3 4 5 6 7 8; do
    [ "$(shasum -a 256 "$file" 2>/dev/null | cut -d' ' -f1)" = "$2" ] && return 0
    [ "$i" = 5 ] && rm -f "$file"
    curl -fsSL -C - --connect-timeout 20 -o "$file" "$1" || true
  done
  rm -f "$file"
  fail "${1##*/} could not be downloaded, or its hash is not the expected one."
}

# retry <command…>: for the package managers' downloads, which give up on the first broken connection
retry() {
  local i
  for i in 1 2 3 4 5 6 7; do "$@" 2>"$work/retry.log" && return 0; done
  tail -n 15 "$work/retry.log" >&2
  fail "Failed: $*"
}

rm -rf "$work"
mkdir -p "$build/downloads" "$build/wheels" "$prefix" "$work/openssl" "$work/libffi"
echo "Downloading the sources…"
pypi=https://files.pythonhosted.org/packages/source
fetch "$pypi/l/lxml/lxml-$LXML.tar.gz" "$LXML_SHA"
fetch "$pypi/c/cffi/cffi-$CFFI.tar.gz" "$CFFI_SHA"
fetch "$pypi/c/cryptography/cryptography-$CRYPTOGRAPHY.tar.gz" "$CRYPTOGRAPHY_SHA"
fetch "$pypi/z/zope_interface/zope_interface-$ZOPE.tar.gz" "$ZOPE_SHA"
fetch "https://download.gnome.org/sources/libxml2/${LIBXML2%.*}/libxml2-$LIBXML2.tar.xz" "$LIBXML2_SHA"
fetch "https://download.gnome.org/sources/libxslt/${LIBXSLT%.*}/libxslt-$LIBXSLT.tar.xz" "$LIBXSLT_SHA"
deps=https://github.com/beeware/cpython-apple-source-deps/releases/download
fetch "$deps/libFFI-$LIBFFI/libffi-$LIBFFI-iphoneos.arm64.tar.gz" "$LIBFFI_SHA"
fetch "$deps/OpenSSL-$OPENSSL/openssl-$OPENSSL-iphoneos.arm64.tar.gz" "$OPENSSL_SHA"
for f in "cffi-$CFFI.tar.gz" "lxml-$LXML.tar.gz" "cryptography-$CRYPTOGRAPHY.tar.gz" "zope_interface-$ZOPE.tar.gz" "libxml2-$LIBXML2.tar.xz" "libxslt-$LIBXSLT.tar.xz"; do
  tar -xf "$build/downloads/$f" -C "$work"
done
tar -xf "$build/downloads/libffi-$LIBFFI-iphoneos.arm64.tar.gz" -C "$work/libffi"
tar -xf "$build/downloads/openssl-$OPENSSL-iphoneos.arm64.tar.gz" -C "$work/openssl"

export IPHONEOS_DEPLOYMENT_TARGET=13.0 # the lowest version Python.xcframework supports
export PATH="$PATH:$slice/bin"         # its compiler wrappers (arm64-apple-ios-clang …); last: it has a dummy python3
jobs="$(sysctl -n hw.ncpu)"

# the build tools, in an environment whose Python then says it is an iPhone, so that they build for one
"$python" -m venv "$work/cross"
retry "$work/cross/bin/pip" install -q --disable-pip-version-check "maturin==1.17.1" "cffi==$CFFI" "setuptools==84.2.1"
"$python" "$slice/platform-config/arm64-iphoneos/make_cross_venv.py" "$work/cross" "$slice/platform-config/arm64-iphoneos"

# configure_lib <folder> [options]: a static C library, installed into $prefix
configure_lib() {
  local dir="$1"; shift
  (
    cd "$work/$dir"
    ./configure --quiet --host=arm64-apple-ios --build="$(uname -m)-apple-darwin" --prefix="$prefix" \
      --disable-shared --enable-static --with-pic --disable-dependency-tracking --without-python "$@" \
      CC=arm64-apple-ios-clang AR=arm64-apple-ios-ar CFLAGS="-O2"
    make -s -j"$jobs"
    make -s install
  ) >"$work/$dir.log" 2>&1 || { tail -n 30 "$work/$dir.log" >&2; fail "$dir did not build (log: $work/$dir.log)."; }
}
echo "Building libxml2 $LIBXML2 and libxslt ${LIBXSLT}…"
configure_lib "libxml2-$LIBXML2" --with-zlib --with-iconv --without-lzma --without-readline --without-history
patch -s -p1 -d "$work/libxslt-$LIBXSLT" <"$work/lxml-$LXML/libxslt-$LIBXSLT-backport1.patch" # lxml ships these fixes
configure_lib "libxslt-$LIBXSLT" --with-libxml-prefix="$prefix" --without-crypto

# wheel <folder>: builds one Python package with the C compiler
wheel() {
  "$work/cross/bin/pip" wheel -q --disable-pip-version-check --no-build-isolation --no-deps -w "$build/wheels" "$work/$1"
}
rm -f "$build"/wheels/*.whl
echo "Building lxml $LXML, zope.interface $ZOPE and cffi ${CFFI}…"
WITH_XML2_CONFIG="$prefix/bin/xml2-config" WITH_XSLT_CONFIG="$prefix/bin/xslt-config" CFLAGS="-O2" LDFLAGS="-liconv -lz" \
  wheel "lxml-$LXML"
wheel "zope_interface-$ZOPE"
# FFI_AVAILABLE_APPLE makes cffi take its callbacks from libffi, whose ready-made ones iOS allows. Its own way
# writes code into memory at run time: that works in the simulator, but a real iPhone ends the app.
PKG_CONFIG=false CFLAGS="-O2 -I$work/libffi/include -DFFI_AVAILABLE_APPLE" LDFLAGS="-L$work/libffi/lib" wheel "cffi-$CFFI"

echo "Building cryptography ${CRYPTOGRAPHY}…"
(
  cd "$work/cryptography-$CRYPTOGRAPHY"
  # the package reads its Python headers next to this folder: ios-arm64/include/python3.14
  export PYO3_CROSS_LIB_DIR="$slice/lib-arm64/$py" PYO3_PYTHON="$work/cross/bin/python"
  # OPENSSL_STATIC stays unset: with it the build links a macOS library. Only static files are there anyway.
  export OPENSSL_DIR="$work/openssl"
  export RUSTFLAGS="-L native=$slice/lib" # libpython3.14 there is the app's Python.framework
  export CARGO_TARGET_DIR="$work/cargo" CARGO_NET_RETRY=10
  retry cargo fetch --quiet --locked --target aarch64-apple-ios
  "$work/cross/bin/maturin" build --quiet --release --locked --strip --target aarch64-apple-ios -i "$PYO3_PYTHON" -o "$build/wheels"
)

# every native module must be an iPhone arm64 library that needs nothing but iOS itself and the app's Python
mkdir -p "$work/check"
for wheel in "$build"/wheels/*.whl; do unzip -q -o "$wheel" -d "$work/check"; done
modules="$(find "$work/check" -name '*.so')"
[ -n "$modules" ] || fail "No native modules were built."
while IFS= read -r so; do
  otool -l "$so" | grep -A3 LC_BUILD_VERSION | grep -q 'platform 2$' || fail "${so##*/} is not an iPhone library."
  other="$(otool -L "$so" | tail -n +2 | awk '{print $1}' | grep -v -e '^/usr/lib/' -e '^/System/' -e 'Python.framework/Python$' -e "${so##*/}\$" || true)"
  [ -z "$other" ] || fail "${so##*/} needs a library the app does not have: $other"
done <<<"$modules"
nm "$work"/check/_cffi_backend.*.so | grep -q ffi_closure_trampoline_table_page || fail "cffi was built without libffi's iPhone callbacks."

rm -rf "$work"
echo "✔ Built for the iPhone:"
ls "$build/wheels"
