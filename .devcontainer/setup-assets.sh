#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

ASSETS="public/assets/splitreality-assets"
STAGING="${ASSETS}.staging"
REPO="https://github.com/AnushkaNagar07/SplitReality-Assets.git"

# Validate the exact filenames consumed by TravelerCharacter.ts. A simple FBX
# count can incorrectly accept an incomplete or stale asset directory.
EXPECTED_FILES=(
  "MALE/Male-Breathing Idle.fbx"
  "MALE/Walking.fbx"
  "MALE/Left Turn.fbx"
  "MALE/Right Turn (1).fbx"
  "FEMALE/FEMALE-Breathing Idle.fbx"
  "FEMALE/Walking.fbx"
  "FEMALE/Left Turn.fbx"
  "FEMALE/female-Right Turn (1).fbx"
)

assets_are_complete() {
  local file
  for file in "${EXPECTED_FILES[@]}"; do
    [ -s "$ASSETS/$file" ] || return 1
  done
}

if assets_are_complete; then
  echo "All eight SplitReality character assets are already available."
  exit 0
fi

echo "Downloading and validating SplitReality character assets..."

TEMP_DIR=$(mktemp -d)
trap 'rm -rf "$TEMP_DIR" "$STAGING"' EXIT

if [ -n "${GITHUB_ASSETS_TOKEN:-}" ]; then
  AUTH_HEADER=$(printf 'x-access-token:%s' "$GITHUB_ASSETS_TOKEN" | base64 | tr -d '\n')
  if ! GIT_TERMINAL_PROMPT=0 git -c "http.https://github.com/.extraheader=AUTHORIZATION: basic $AUTH_HEADER" clone --depth 1 "$REPO" "$TEMP_DIR/assets"; then
    echo "Unable to download private character assets. Check GITHUB_ASSETS_TOKEN and repository read access." >&2
    if [ -n "${VERCEL:-}" ]; then
      exit 1
    fi
    exit 0
  fi
elif [ -n "${VERCEL:-}" ]; then
  echo "GITHUB_ASSETS_TOKEN is required to download private character assets on Vercel." >&2
  exit 1
elif ! GIT_TERMINAL_PROMPT=0 git clone --depth 1 "$REPO" "$TEMP_DIR/assets"; then
  echo "Private character assets unavailable. Check repository access; Codespaces can still start without them." >&2
  exit 0
fi

# Validate the private repository before touching the current asset directory.
for file in "${EXPECTED_FILES[@]}"; do
  if [ ! -s "$TEMP_DIR/assets/$file" ]; then
    echo "Required character asset is missing or empty in SplitReality-Assets: $file" >&2
    exit 1
  fi
done

mkdir -p "$(dirname "$ASSETS")"
rm -rf "$STAGING"
mkdir -p "$STAGING"
cp -R "$TEMP_DIR/assets/MALE" "$STAGING/"
cp -R "$TEMP_DIR/assets/FEMALE" "$STAGING/"

for file in "${EXPECTED_FILES[@]}"; do
  if [ ! -s "$STAGING/$file" ]; then
    echo "Character asset copy failed validation: $file" >&2
    exit 1
  fi
done

# Replace the destination only after every source and copied file is verified.
rm -rf "$ASSETS"
mv "$STAGING" "$ASSETS"

echo "All eight character assets copied and validated successfully."
