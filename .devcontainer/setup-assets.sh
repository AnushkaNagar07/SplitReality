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

if [ -n "${GITHUB_ASSETS_TOKEN:-}" ]; then
  AUTH_HEADER=$(printf 'x-access-token:%s' "$GITHUB_ASSETS_TOKEN" | base64 | tr -d '\n')
  if ! GIT_TERMINAL_PROMPT=0 git -c "http.https://github.com/.extraheader=AUTHORIZATION: basic $AUTH_HEADER" clone --depth 1 "$REPO" "$TEMP_DIR/assets"; then
    echo "Unable to download private character assets. Check GITHUB_ASSETS_TOKEN and repository access." >&2
    if [ "${VERCEL:-}" = "1" ]; then
      exit 1
    fi
    exit 0
  fi
elif [ "${VERCEL:-}" = "1" ]; then
  echo "GITHUB_ASSETS_TOKEN is required to download private character assets on Vercel." >&2
  exit 1
elif ! GIT_TERMINAL_PROMPT=0 git clone --depth 1 "$REPO" "$TEMP_DIR/assets"; then
  echo "Private character assets unavailable. Check repository access."
  exit 0
fi

mkdir -p "$ASSETS"

cp -Rn "$TEMP_DIR/assets/MALE" "$ASSETS/"
cp -Rn "$TEMP_DIR/assets/FEMALE" "$ASSETS/"

echo "Character assets copied successfully."
