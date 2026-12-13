#!/usr/bin/env bash
set -euo pipefail

# Cross-compiles a 64-bit Windows executable (dist/lumaraw-win64.exe) from Linux or macOS.
# Usage:
#   ./build-windows.sh
#   ./build-windows.sh --offline

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

TARGET="x86_64-pc-windows-gnu"
OFFLINE_FLAG=""

if [[ "${1:-}" == "--offline" ]]; then
  OFFLINE_FLAG="--offline"
fi

if ! command -v cargo >/dev/null 2>&1; then
  echo "Error: cargo not found. Install Rust via https://rustup.rs" >&2
  exit 1
fi

if ! command -v x86_64-w64-mingw32-gcc >/dev/null 2>&1; then
  echo "Error: MinGW-w64 64-bit linker (x86_64-w64-mingw32-gcc) is required to cross-compile Windows .exe." >&2
  echo "  Ubuntu/Debian : sudo apt install mingw-w64" >&2
  echo "  Fedora        : sudo dnf install mingw64-gcc" >&2
  echo "  Arch Linux    : sudo pacman -S mingw-w64-gcc" >&2
  echo "  macOS         : brew install mingw-w64" >&2
  exit 1
fi

if [[ -z "$OFFLINE_FLAG" ]] && command -v rustup >/dev/null 2>&1; then
  if ! rustup target list --installed | grep -q "^${TARGET}$"; then
    echo "==> Adding Rust target ${TARGET}..."
    rustup target add "$TARGET"
  fi
fi

echo "==> Cross-compiling 64-bit Windows binary (${TARGET})..."
CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER=x86_64-w64-mingw32-gcc \
  cargo build --release --target "$TARGET" $OFFLINE_FLAG

mkdir -p dist
cp "target/${TARGET}/release/lumaraw.exe" "dist/lumaraw-win64.exe"

echo ""
echo "Build succeeded!"
echo "  Output : ${SCRIPT_DIR}/dist/lumaraw-win64.exe"
ls -lh "dist/lumaraw-win64.exe" | awk '{print "  Size   : " $5}'
if command -v sha256sum >/dev/null 2>&1; then
  echo "  SHA256 : $(sha256sum dist/lumaraw-win64.exe | awk '{print $1}')"
elif command -v shasum >/dev/null 2>&1; then
  echo "  SHA256 : $(shasum -a 256 dist/lumaraw-win64.exe | awk '{print $1}')"
fi
