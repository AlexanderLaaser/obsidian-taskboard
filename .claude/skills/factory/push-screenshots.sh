#!/usr/bin/env bash
# Usage: push-screenshots.sh <issue number> <png>...
# Commits the images to the factory-screenshots branch without touching any checkout
# and prints one markdown image line per file.
set -euo pipefail
n=$1; shift
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
export GIT_INDEX_FILE="$tmp/index"
parent=""
if git ls-remote --exit-code origin refs/heads/factory-screenshots >/dev/null; then
  git fetch -q origin factory-screenshots
  parent=$(git rev-parse FETCH_HEAD)
  git read-tree "$parent"
fi
for f in "$@"; do
  blob=$(git hash-object -w "$f")
  git update-index --add --cacheinfo "100644,$blob,issue-$n/$(basename "$f")"
done
tree=$(git write-tree)
sha=$(git commit-tree "$tree" ${parent:+-p "$parent"} -m "Screenshots for issue #$n")
git push -q origin "$sha:refs/heads/factory-screenshots"
url=$(git remote get-url origin); url=${url%.git}
# commit permalinks keep old PRs intact when a later run overwrites a file
for f in "$@"; do
  name=$(basename "$f")
  echo "![${name%.png}]($url/blob/$sha/issue-$n/$name?raw=true)"
done
