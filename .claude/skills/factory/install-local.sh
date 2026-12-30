#!/usr/bin/env bash
# Builds origin/main plus every ready factory branch that has a worktree, and installs
# it into the vaults listed in deploy.local.sh. Prints which features are included.
# shortcut: no lock, two runs finishing in the same minute can clash; rerun then.
set -euo pipefail
root=$(git worktree list --porcelain | sed -n '1s/^worktree //p')
preview="$root/.claude/worktrees/preview"

vaults=""
list=$(sed -n 's/^OBSIDIAN_VAULT=\([^ ]*\).*/\1/p' "$root/deploy.local.sh")
IFS=: read -ra entries <<< "$list"
for v in "${entries[@]}"; do
  abs=$(cd "$root" && cd "$v" && pwd) # fails on a missing vault
  vaults="${vaults:+$vaults:}$abs"
done
[ -n "$vaults" ] || { echo "No OBSIDIAN_VAULT=... line in deploy.local.sh" >&2; exit 1; }

git fetch -q origin
[ -d "$preview" ] || git worktree add -q --detach "$preview" origin/main
cd "$preview"
git checkout -q -f --detach origin/main # disposable: rebuilt from scratch every time

while read -r branch wt; do
  [ "$(git config "branch.$branch.factoryReady" || true)" = true ] || continue
  if git merge -q --no-edit "$branch" >/dev/null 2>&1; then
    echo "included: $branch ($wt)"
  else
    git merge --abort
    echo "CONFLICT, not installed: $branch ($wt)"
  fi
done < <(git worktree list --porcelain |
  awk '/^worktree /{w=substr($0,10)} /^branch refs\/heads\/factory\/issue-/{print substr($2,12), w}')

npm ci --silent
OBSIDIAN_VAULT="$vaults" npm run build
