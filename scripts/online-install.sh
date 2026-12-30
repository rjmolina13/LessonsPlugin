#!/usr/bin/env bash
# LessonsPlugin — Online Installer (macOS / Linux / WSL)
# Source: https://github.com/rjmolina13/LessonsPlugin/blob/main/scripts/online-install.sh
# Short URL: https://i.rubyj.xyz/LessonsInstaller.sh
#
# Flow:
#   1. Verify Node.js >= 18 and extraction tools.
#   2. Download LessonsPlugin archive from GitHub into an isolated temp directory.
#   3. Run scripts/install.mjs (reconnecting /dev/tty so interactive prompts work under curl | bash).
#   4. Always delete the temp directory on exit (success, error, or Ctrl+C).

set -euo pipefail

REPO_OWNER="rjmolina13"
REPO_NAME="LessonsPlugin"
REF="${LESSONS_PLUGIN_REF:-main}"

if ! printf '%s' "$REF" | grep -Eq '^[A-Za-z0-9._/-]+$' || printf '%s' "$REF" | grep -q '\.\.'; then
  echo "Error: invalid LESSONS_PLUGIN_REF value: $REF" >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (>= 18) is required to run LessonsPlugin." >&2
  echo "Install Node.js from https://nodejs.org/ and re-run this installer." >&2
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "Error: Node.js >= 18 is required (found $(node -v))." >&2
  exit 1
fi

if ! command -v tar >/dev/null 2>&1; then
  echo "Error: 'tar' is required to extract the LessonsPlugin archive." >&2
  exit 1
fi

DOWNLOADER=""
if command -v curl >/dev/null 2>&1; then
  DOWNLOADER="curl"
elif command -v wget >/dev/null 2>&1; then
  DOWNLOADER="wget"
else
  echo "Error: either 'curl' or 'wget' is required to download LessonsPlugin." >&2
  exit 1
fi

ARCHIVE_URL="${LESSONS_PLUGIN_ARCHIVE_URL:-https://codeload.github.com/${REPO_OWNER}/${REPO_NAME}/tar.gz/${REF}}"

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/lessons-plugin-install.XXXXXXXXXX")"
cleanup() {
  if [ -n "${TMP_DIR:-}" ] && [ -d "$TMP_DIR" ]; then
    rm -rf "$TMP_DIR"
  fi
}
trap cleanup EXIT INT TERM

ARCHIVE_PATH="${TMP_DIR}/lessons-plugin.tar.gz"
EXTRACT_DIR="${TMP_DIR}/src"
mkdir -p "$EXTRACT_DIR"

echo "Downloading LessonsPlugin (${REF}) into temporary directory..."
if [ "$DOWNLOADER" = "curl" ]; then
  curl -fsSL "$ARCHIVE_URL" -o "$ARCHIVE_PATH"
else
  wget -qO "$ARCHIVE_PATH" "$ARCHIVE_URL"
fi

tar -xzf "$ARCHIVE_PATH" -C "$EXTRACT_DIR"

REPO_DIR="$(find "$EXTRACT_DIR" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
if [ -z "$REPO_DIR" ] || [ ! -f "${REPO_DIR}/scripts/install.mjs" ]; then
  echo "Error: downloaded archive did not contain scripts/install.mjs." >&2
  exit 1
fi

# Run installer from the user's original CWD (never cd into TMP_DIR so --scope project works).
# When invoked via `curl ... | bash`, reconnect /dev/tty so interactive prompts work cleanly.
EXIT_CODE=0
if [ ! -t 0 ] && [ -t 1 ] && [ -r /dev/tty ] && ( : < /dev/tty ) 2>/dev/null; then
  node "${REPO_DIR}/scripts/install.mjs" "$@" < /dev/tty || EXIT_CODE=$?
else
  node "${REPO_DIR}/scripts/install.mjs" "$@" || EXIT_CODE=$?
fi

exit "$EXIT_CODE"
