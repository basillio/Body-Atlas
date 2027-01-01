#!/usr/bin/env bash
# macOS (including system Bash 3.2) and Ubuntu. No global changes to PATH.
set -euo pipefail
cd -- "$(dirname -- "$0")"
fail() { printf '\n%s\n' "$*" >&2; exit 1; }
usable() {
  node --no-warnings -e 'if (+process.versions.node.split(".")[0]<24 || !require("node:sqlite").DatabaseSync) process.exit(1)' >/dev/null 2>&1 &&
    npm --version >/dev/null 2>&1
}
[ -f scripts/local.mjs ] && [ -f package-lock.json ] || fail "Extract the complete Body Atlas ZIP first."
printf '[1/4] Проверка Node.js, npm и SQLite…\n'
if ! usable || [ "${ATLAS_PORTABLE:-0}" = 1 ]; then
  version=v24.24.0
  case "$(uname -s)" in
    Darwin) os=darwin; home="$HOME/Library/Application Support/BodyAtlas" ;;
    Linux) os=linux; home="${XDG_DATA_HOME:-$HOME/.local/share}/body-atlas" ;;
    *) fail "Unsupported OS. See README.md." ;;
  esac
  case "$(uname -m)" in
    x86_64|amd64) arch=x64 ;;
    aarch64|arm64) arch=arm64 ;;
    *) fail "Install Node.js 24+ with npm for this architecture. See README.md." ;;
  esac
  name="node-$version-$os-$arch"
  archive="$name.tar.gz"
  runtime="$home/$name"
  export PATH="$runtime/bin:$PATH"
  if [ ! -x "$runtime/bin/node" ] || [ ! -x "$runtime/bin/npm" ] || ! usable; then
    if [ "$os" = linux ]; then
      packages=()
      command -v curl >/dev/null || command -v wget >/dev/null || packages+=(curl)
      command -v tar >/dev/null || packages+=(tar)
      command -v gzip >/dev/null || packages+=(gzip)
      command -v sha256sum >/dev/null || packages+=(coreutils)
      [ -s /etc/ssl/certs/ca-certificates.crt ] || packages+=(ca-certificates)
      if [ "${#packages[@]}" -gt 0 ]; then
        command -v apt-get >/dev/null || fail "Missing system tools: ${packages[*]}"
        echo "Ubuntu packages: ${packages[*]}"
        if [ "$(id -u)" = 0 ]; then
          apt-get update && apt-get install -y --no-install-recommends "${packages[@]}"
        else
          sudo apt-get update && sudo apt-get install -y --no-install-recommends "${packages[@]}"
        fi
      fi
    fi
    mkdir -p "$home"
    tmp="$(mktemp -d "$home/.setup.XXXXXXXX")"
    trap 'rm -rf -- "$tmp"' EXIT
    url="https://nodejs.org/dist/$version/$archive"
    echo "Установка Node.js и npm в $runtime"
    if command -v curl >/dev/null; then
      curl --fail --show-error --location --proto '=https' --proto-redir '=https' --retry 2 --connect-timeout 20 --output "$tmp/$archive" "$url"
    else
      wget --https-only --tries=3 -O "$tmp/$archive" "$url"
    fi
    expected="$(awk -v file="$archive" '$2==file {print $1}' scripts/node-sha256.txt)"
    if [ "$os" = darwin ]; then
      digest="$(shasum -a 256 "$tmp/$archive")"
    else
      digest="$(sha256sum "$tmp/$archive")"
    fi
    [ "${#expected}" = 64 ] && [ "${digest%% *}" = "$expected" ] || fail "SHA-256 mismatch. Installation stopped."
    tar -xzf "$tmp/$archive" -C "$tmp"
    [ -x "$tmp/$name/bin/node" ] && [ -x "$tmp/$name/bin/npm" ] || fail "Incomplete archive."
    if [ -e "$runtime" ]; then mv "$runtime" "$runtime.old-$(date +%s)-$$"; fi
    mv "$tmp/$name" "$runtime"
    rm -rf -- "$tmp"
    trap - EXIT
    hash -r
    usable || fail "Node.js did not start. Check system compatibility and README.md."
  fi
fi
exec node scripts/local.mjs
