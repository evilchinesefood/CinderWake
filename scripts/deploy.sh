#!/usr/bin/env bash
# Builds the game and puts it on dev.jdayers.com/cinderwake/. Run it on a computer whose SSH key the server knows.
# Usage: scripts/deploy.sh          build, test and upload
#        scripts/deploy.sh --check  build, test and only list what would be uploaded
set -euo pipefail
cd "$(dirname "$0")/.."
target=${CINDERWAKE_TARGET:-johnayers@johndayers.com:/home/johnayers/dev.jdayers.com/cinderwake/}
page=${CINDERWAKE_URL:-https://dev.jdayers.com/cinderwake/}
dry=(); [ "${1:-}" = "--check" ] && dry=(-n -v)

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
