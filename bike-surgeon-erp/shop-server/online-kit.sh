#!/bin/bash
# Today's copy of everything the shop server needs, as one tar stream on stdout (only through the shop's own login):
# the two MySQL databases at one exact place of the change log, their logins, the panels' folders (code, node, .env, files)
# with every SQLite file as a clean snapshot. Runs as root on the online server; prints nothing else on stdout.
set -u
umask 077
# kit code = only the code + .env (no database, no data or picture folders): the shop's own update (it puts its own lines back)
if [ "${1:-}" = code ]; then
  cd / && exec tar -czf - --exclude='*/node_modules/.cache' --exclude='*/.pm2' --exclude='*/.cache' --exclude='*/.npm' \
    --exclude='*.db' --exclude='*.db-wal' --exclude='*.db-shm' --exclude='*.sqlite' --exclude='*/data' \
    --exclude='*/uploads' --exclude='*/photos' --exclude='*/files' --exclude='*/bills' --exclude='*/backups' \
    home/bikesurgeon-panel home/bikesurgeon-inventory $( [ -d /home/bill-renderer ] && echo home/bill-renderer )
fi
C=/root/.bs-shop.env; g() { grep "^$1=" "$C" | tail -1 | cut -d= -f2-; }
DBBS=$(g DB_BS); DBML=$(g DB_ML)
T=$(mktemp -d /root/.bs-kit-XXXXXX); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/kit/mysql" "$T/kit/snap"
MD=$(command -v mysqldump || command -v mariadb-dump)
X=--defaults-extra-file=/root/.bs-shop-my.cnf   # the database's root (written by update.sh shop)
GT=(); "$MD" --version 2>/dev/null | grep -qi mariadb && SD=--master-data=2 || { SD=--source-data=2; GT=(--set-gtid-purged=OFF); }
"$MD" $X --single-transaction --quick $SD "${GT[@]}" --routines --triggers --events --databases "$DBBS" ${DBML:+"$DBML"} > "$T/kit/mysql/data.sql" 2>"$T/err" \
  || { cat "$T/err" >&2; exit 1; }
# the logins that have rights on the two databases (as they are, with their password hashes)
for UH in $(mysql $X -N -B -e "SELECT DISTINCT CONCAT(QUOTE(User),'@',QUOTE(Host)) FROM mysql.db WHERE Db IN ('$DBBS','$DBML') UNION SELECT DISTINCT CONCAT(QUOTE(User),'@',QUOTE(Host)) FROM mysql.tables_priv WHERE Db IN ('$DBBS','$DBML')"); do
  case "$UH" in *"'root'"*|*"'bs_shoprepl'"*) continue;; esac
  # the password as hex (MySQL 8: the hash has bytes that do not survive as text); MariaDB prints it as text anyway
  CU=$(mysql $X -N -B -e "SET SESSION print_identified_with_as_hex = ON; SHOW CREATE USER $UH" 2>/dev/null || mysql $X -N -B -e "SHOW CREATE USER $UH" 2>/dev/null)
  echo "$(echo "$CU" | sed 's/^CREATE USER /CREATE USER IF NOT EXISTS /');"
  mysql $X -N -B -e "SHOW GRANTS FOR $UH" | sed 's/$/;/'
done > "$T/kit/mysql/users.sql"
# every panel's SQLite file, clean (the panels keep running)
N=$(ls -d /home/bikesurgeon-panel/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)/node
find /home/bikesurgeon-panel /home/bikesurgeon-inventory -path '*/node_modules' -prune -o -type f \( -name '*.db' -o -name '*.sqlite' \) -print 2>/dev/null |
while read -r f; do
  head -c 16 "$f" 2>/dev/null | grep -q 'SQLite format 3' || continue
  mkdir -p "$T/kit/snap$(dirname "$f")"
  "$N" --disable-warning=ExperimentalWarning -e 'const{DatabaseSync}=require("node:sqlite");const d=new DatabaseSync(process.argv[1],{readOnly:true});d.exec("PRAGMA busy_timeout=10000");d.exec("VACUUM INTO "+JSON.stringify(process.argv[2]).replace(/^"|"$/g,"\x27"))' "$f" "$T/kit/snap$f" 2>>"$T/err" \
    && echo "$f" >> "$T/kit/sqlite-files.txt"
done
{ echo "DB_BS=$DBBS"; echo "DB_ML=$DBML"; echo "MYSQL_VERSION=$(mysql $X -N -B -e 'SELECT VERSION()')"; echo "REPL_PASS=$(g REPL_PASS)"; echo "SYNC_KEY=$(g SYNC_KEY)"
  echo "ONLINE_ROOT_KEY=$(cat /root/.ssh/id_ed25519.pub)"; echo "MADE=$(date -Is)"; } > "$T/kit/meta.env"
for u in bikesurgeon-panel bikesurgeon-inventory; do su - "$u" -c 'export PATH=$(ls -d ~/.nvm/versions/node/v22*/bin | sort -V | tail -1):$PATH; npx pm2 jlist 2>/dev/null' > "$T/kit/pm2-$u.json" 2>/dev/null; done
cd /
tar -czf - --exclude='*/node_modules/.cache' --exclude='*/.pm2/logs/*' --exclude='*/.cache/*' --exclude='*/.npm/_cacache/*' \
  --exclude='*.db' --exclude='*.db-wal' --exclude='*.db-shm' --exclude='*.sqlite' \
  home/bikesurgeon-panel home/bikesurgeon-inventory $( [ -d /home/bill-renderer ] && echo home/bill-renderer ) -C "$T" kit
