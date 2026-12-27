#!/usr/bin/env bash
# Set CINDERWAKE_TARGET or git config --local cinderwake.target to user@host:/path/to/game/.
# Set CINDERWAKE_URL to the matching public page when deploying elsewhere.
# Usage: scripts/deploy.sh          build, test and upload
#        scripts/deploy.sh --check  build, test and only list what would be uploaded
set -euo pipefail
cd "$(dirname "$0")/.."
target=${CINDERWAKE_TARGET:-$(git config --local --get cinderwake.target 2>/dev/null || true)}
if [[ -z "$target" || "$target" == -* ]]; then
  echo 'Set CINDERWAKE_TARGET to your rsync destination (user@host:/path/to/game/).' >&2
  exit 1
fi
page=${CINDERWAKE_URL:-https://dev.jdayers.com/cinderwake/}
dry=(); [ "${1:-}" = "--check" ] && dry=(-n -v)

# Say what is missing before spending a minute on the build.
node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 18) ? 0 : 1)' 2>/dev/null || { echo "This needs Node 22.18 or newer. You have $(node -v 2>/dev/null || echo none)." >&2; exit 1; }
command -v rsync >/dev/null || { echo "This needs rsync, which is not installed." >&2; exit 1; }
case $target in *:*) ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=15 "${target%%:*}" true || { echo "Could not sign in to the server with this computer's SSH key." >&2; exit 1; };; esac

[ -d node_modules ] || npm ci
npm test
npm run build

send() { rsync -rlptz ${dry[@]+"${dry[@]}"} --delay-updates --chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r -e 'ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=15' "$@" "$target"; }
# The page and its offline helper go last, so nobody is ever sent to files that are not there yet. Nothing is deleted.
send --exclude=index.html --exclude=sw.js --exclude=shots/ dist/
send dist/index.html dist/sw.js
[ ${#dry[@]} -gt 0 ] && exit 0

# The live page must be the one that was just built.
curl -fsS --max-time 20 "$page" | cmp - dist/index.html
echo "Live: $page"
