#!/usr/bin/env bash
set -e

cd "$(dirname "$0")/.."

ASSETS="public/assets/splitreality-assets"
REPO="https://github.com/AnushkaNagar07/SplitReality-Assets.git"

if [ -d "$ASSETS" ] && [ "$(find "$ASSETS" -type f -iname '*.fbx' | wc -l)" -ge 8 ]; then
  echo "Character assets already available."
  exit 0
fi

echo "Downloading SplitReality character assets..."

TEMP_DIR=$(mktemp -d)
trap 'rm -rf "$TEMP_DIR"' EXIT

if ! GIT_TERMINAL_PROMPT=0 git clone --depth 1 "$REPO" "$TEMP_DIR/assets"; then
  echo "Private character assets unavailable. Check repository access."
  exit 0
fi

mkdir -p "$ASSETS"

cp -Rn "$TEMP_DIR/assets/MALE" "$ASSETS/"
cp -Rn "$TEMP_DIR/assets/FEMALE" "$ASSETS/"

echo "Character assets copied successfully."
