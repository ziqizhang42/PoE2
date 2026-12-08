#!/usr/bin/env bash
# Pin a PoE2-engine release, refresh the lockfile and test fixture, run the
# checks, and commit. Run on a development machine with Docker, never on the
# server: afterwards `git push`, then run scripts/deploy.sh on the server.
#
#   scripts/upgrade-engine.sh          the latest release
#   scripts/upgrade-engine.sh 0.3.2    a specific release
set -euo pipefail
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/.."

die() { echo "upgrade-engine: $*" >&2; exit 1; }
step() { printf '\n==> %s\n' "$*"; }

[ ! -f .env.prod ] || die "this looks like the production server. Upgrade on a development machine, push, then run scripts/deploy.sh here."

workspace=pnpm-workspace.yaml
fixture=frontend/src/test/engine.ts
files=("$workspace" pnpm-lock.yaml "$fixture")
git diff --quiet HEAD -- "${files[@]}" || die "commit or discard your own edits to ${files[*]} first"

# Portable in-place edit: BSD and GNU sed disagree on a bare -i.
edit() { sed -i.bak -e "$1" "$2" && rm -f "$2.bak"; }
tooling() { docker compose run --rm --no-deps tooling "$@"; }

step "Finding the release"
release=${1:+tags/v$1}
url=$(curl -fsSL "https://api.github.com/repos/ziqizhang42/PoE2-engine/releases/${release:-latest}" \
  | grep -o '"browser_download_url": *"[^"]*\.tgz"' | cut -d'"' -f4 | sed -n 1p)
[ -n "$url" ] || die "no .tgz asset found for release ${1:-latest}"
echo "$url"

step "Pinning the engine and installing"
edit "s#\(\"@poe2/engine-wasm\": \).*#\1$url#" "$workspace"
grep -qF "\"@poe2/engine-wasm\": $url" "$workspace" || die "could not update $workspace"
if git diff --quiet -- "$workspace"; then
  echo "Already on $url."
  exit 0
fi
trap 'echo "
upgrade-engine: stopped; nothing was committed. Undo with: git checkout -- ${files[*]}" >&2' ERR
tooling pnpm install

# The fixture's engine version is typed to the installed package's exact version.
# Read it from the package itself: the lockfile's catalog entry records the
# tarball URL there, not the version.
version=$(docker compose run --rm --no-deps -T -w /app/frontend tooling \
  node -p 'require("@poe2/engine-wasm/package.json").version')
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "could not read the installed engine version (got '$version')"
edit "s/\(TEST_ENGINE_VERSION: AnalysisSuccess\[\"engineVersion\"\] = \)\"[^\"]*\"/\1\"$version\"/" "$fixture"
grep -qF "= \"$version\";" "$fixture" || die "could not update $fixture"

step "Checking v$version (format, lint, types, tests, build)"
tooling sh -c 'pnpm run check && pnpm run build'
trap - ERR

git commit --quiet -m "upgrade engine to v$version" -- "${files[@]}"
echo "
Committed: $(git log -1 --oneline)
Next: git push, then on the server run scripts/deploy.sh
A running dev server keeps serving the old engine's code from the cache Vite
builds when it starts: docker compose restart frontend"
