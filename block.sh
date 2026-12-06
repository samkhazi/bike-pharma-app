#!/bin/bash
# 28b: block logins for good. A blocked number never logs in or signs up again (website and the Play Store app): the login page says
# "This user is blocked." Admin's Active switch cannot undo it. Run as root or as the site user (a copy of the database is kept first):
#   bash /home/bikepharma/htdocs/bikepharma.com/block.sh <staff ID or mobile> [more ...]       (a staff ID like in Admin > Users, or a 10-digit mobile)
#   bash /home/bikepharma/htdocs/bikepharma.com/block.sh --undo <staff ID or mobile>           (take the block off; the login stays Inactive)
D="$(cd "$(dirname "$0")" && pwd)"; cd "$D" || exit 1
OWNER="$(stat -c %U "${DATA_DIR:-$D/data}" 2>/dev/null || echo bikepharma)"
if [ "$(id -u)" = "0" ] && [ "$OWNER" != "root" ]; then exec sudo -u "$OWNER" -H bash "$D/block.sh" "$@"; fi
if ! command -v node >/dev/null 2>&1; then
  for n in /usr/bin/node /usr/local/bin/node /usr/local/node*/bin/node /opt/node*/bin/node "$HOME"/.nvm/versions/node/*/bin/node; do
    [ -x "$n" ] && { export PATH="$(dirname "$n"):$PATH"; break; }
  done
fi
CMD=block; [ "$1" = "--undo" ] && { CMD=unblock; shift; }
[ -n "$1" ] || { echo "usage: bash block.sh [--undo] <staff ID or mobile> [more ...]"; exit 2; }
NODE_ARGS=""; node -e "require('node:sqlite')" >/dev/null 2>&1 || NODE_ARGS="--experimental-sqlite"
B="data/before-block-$(date +%Y%m%d-%H%M%S)-$$.sqlite"
DBF="${DATA_DIR:-data}/bikepharma.sqlite"; [ -n "$DATA_DIR" ] && B="$DATA_DIR/$(basename "$B")"
if [ -f "$DBF" ]; then node --no-warnings $NODE_ARGS -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync(process.argv[1]).exec(\"VACUUM INTO '\"+process.argv[2]+\"'\")" "$DBF" "$B" && echo "backup: $B" || { echo "backup failed, nothing changed"; exit 1; }; fi
node --no-warnings $NODE_ARGS admin.mjs "$CMD" "$@"
