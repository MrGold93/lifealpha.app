#!/usr/bin/env bash
# Publish the current `staging` branch to the lifealpha-staging repository,
# which GitHub Pages serves at https://staging.lifealpha.app.
#
# usage: scripts/publish-staging.sh /path/to/lifealpha-staging-clone
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)"
DEST="${1:?path to a clone of MrGold93/lifealpha-staging}"
BRANCH="$(git -C "$SRC" rev-parse --abbrev-ref HEAD)"
[ "$BRANCH" = "staging" ] || { echo "Switch to the staging branch first (on $BRANCH)." >&2; exit 1; }
[ -z "$(git -C "$SRC" status --porcelain)" ] || { echo "Commit your changes first." >&2; exit 1; }
COMMIT="$(git -C "$SRC" rev-parse --short HEAD)"

# Replace the site files with the staging branch's tracked files (keep the staging repo's own .git).
find "$DEST" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
git -C "$SRC" archive HEAD | tar -x -C "$DEST"
rm -rf "$DEST/.github"                       # tests run in the main repository, not here
echo "staging.lifealpha.app" > "$DEST/CNAME" # this copy is served at the staging address

git -C "$DEST" add -A
git -C "$DEST" -c user.name="MrGold93" -c user.email="MrGold93@users.noreply.github.com" \
  commit -q -m "Publish staging $COMMIT" || { echo "Nothing changed."; exit 0; }
git -C "$DEST" -c push.negotiate=true push -q origin HEAD:main
echo "Published staging $COMMIT to staging.lifealpha.app"
