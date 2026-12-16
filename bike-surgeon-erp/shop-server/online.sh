#!/bin/bash
# Bike Surgeon shop server, the ONLINE side (Sam 16 Dec: the counters work without internet). update.sh runs this file for
# the word  shop  (as root, on the online server):
#   bash /root/bs-erp-update.sh shop          pair the shop server: paste the line from the shop PC (Desktop > Bike Surgeon
#                                             shop key.txt). Makes the login the shop's tunnel uses (it can do nothing else),
#                                             gets MySQL ready to copy both ways (nothing is copied yet), once.
#   bash /root/bs-erp-update.sh shop status   is the shop linked, how far each copy is (changes nothing)
#   bash /root/bs-erp-update.sh shop live     the test day: the shop server becomes the place where changes are made (a fresh
#                                             copy of everything first, then both ways); asks YES
#   bash /root/bs-erp-update.sh shop off      back to the way before: everything here again (the shop's last changes first)
# Nothing in this file prints a password or a key.
set -u
CODE=${CODE:?}; B=${B:?}; PANEL=${PANEL:?}; FD=${FD:?}; PU=${PU:?}
SUB=${1:-pair}
SH=$CODE/shop-server
GATE=/usr/local/sbin/bs-shop-gate
KIT=/usr/local/sbin/bs-shop-kit
U=bsshop
CONF=/root/.bs-shop.env              # SYNC_KEY + MySQL copy logins (root only)
say() { printf '%s\n' "$*"; }
getv() { [ -f "$CONF" ] && grep "^$1=" "$CONF" | tail -1 | cut -d= -f2- || true; }
setv() { touch "$CONF"; chmod 600 "$CONF"; { grep -v "^$1=" "$CONF" || true; echo "$1=$2"; } > "$CONF.n" && mv "$CONF.n" "$CONF"; chmod 600 "$CONF"; }
rnd() { "$B/node" -e 'console.log(require("node:crypto").randomBytes(24).toString("hex"))'; }
MYCNF=${MYCNF:-/root/.bs-shop-my.cnf}
my() { mysql --defaults-extra-file="$MYCNF" "$@"; }   # the database's root (update.sh found it: CloudPanel's master login)
sq() { my -N -B -e "$1"; }
fdenv() { { grep -v "^$1=" "$FD/.env" || true; echo "$1=$2"; } > "$FD/.env.n" && cat "$FD/.env.n" > "$FD/.env"; rm -f "$FD/.env.n"; }
pm2p() { su - "$PU" -c "export PATH=$B:\$PATH; cd $PANEL && npx pm2 $*"; }
# BS_MIRROR=1 in every panel's .env (the jobs that change or send run only at the shop), then every panel restarts
mirror() {
  local f; for f in "$PANEL/.env" "$PANEL"/portals/*/.env /home/bikesurgeon-inventory/htdocs/*/.env; do
    [ -f "$f" ] || continue; { grep -v '^BS_MIRROR=' "$f" || true; [ "$1" = 1 ] && echo "BS_MIRROR=1"; } > "$f.n" && cat "$f.n" > "$f"; rm -f "$f.n"; done
  pm2p restart all >/dev/null 2>&1
  local IB; IB=$(ls -d /home/bikesurgeon-inventory/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1); [ -n "$IB" ] || IB=$B
  su - bikesurgeon-inventory -c "export PATH=$IB:\$PATH; npx pm2 restart all >/dev/null 2>&1"
}

sq 'SELECT 1' >/dev/null || { say "The database could not be opened as its root. Nothing changed. Send me a screenshot."; exit 1; }
VER=$(sq 'SELECT VERSION()')
MARIA=0; case "$VER" in *MariaDB*) MARIA=1;; esac
# the two databases that go to the shop (from the admin panel's .env)
ADMENV=$(ls "$PANEL/.env" "$PANEL"/portals/*/.env 2>/dev/null | xargs grep -l '^OLD_DB_BS=' 2>/dev/null | head -1)
DBBS=$(grep '^OLD_DB_BS=' "$ADMENV" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"'"'"' \r')
DBML=$(grep -h '^OLD_DB_ML=' "$PANEL"/portals/*/.env "$PANEL/.env" /home/bikesurgeon-inventory/htdocs/*/.env 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"'"'"' \r')
[ -n "$DBBS" ] || { say "The Bike Surgeon database name (OLD_DB_BS) was not found in the panels' .env. Nothing changed."; exit 1; }

repl_status() {   # "on|off  seconds-behind  error" of this server's copy FROM the shop
  local s; if [ $MARIA = 1 ]; then s=$(my -e 'SHOW SLAVE STATUS\G' 2>/dev/null); else s=$(my -e 'SHOW REPLICA STATUS\G' 2>/dev/null); fi
  [ -z "$s" ] && { echo "none"; return; }
  echo "$s" | awk -F': ' '/(Slave|Replica)_SQL_Running:/{r=$2} /Seconds_Behind_(Master|Source):/{b=$2} /Last_SQL_Error:/{e=$2} END{print r" "b" "e}'
}

if [ "$SUB" = status ]; then
  say "== Shop server"
  [ -f "$CONF" ] || { say "Not paired yet:  bash /root/bs-erp-update.sh shop"; exit 0; }
  M=$(grep '^SHOP_MODE=' "$FD/.env" | cut -d= -f2-); say "Mode here: ${M:-off (everything here, as before)}"
  if curl -s -m 3 http://127.0.0.1:4022/healthz | grep -q ok; then say "OK      shop server linked (its tunnel is up)"; else say "--      shop server not linked now (shop PC or shop internet off)"; fi
  say "MySQL copy from the shop: $(repl_status)"
  if [ "$(getv LIVE)" = 1 ]; then
    # a bill made here after going live has an EVEN id: only the old billing site makes those (it must not make bills now)
    OB=$(sq "SELECT COUNT(*) FROM \`$DBBS\`.invoice WHERE MOD(id, 2) = 0 AND created_at >= '$(getv LIVE_AT)'" 2>/dev/null)
    [ "${OB:-0}" -gt 0 ] 2>/dev/null && say "WARNING $OB bill(s) made on the OLD billing site since going live: bills must be made only in the ERP (shop)."
  fi
  K=$(getv SYNC_KEY); [ -n "$K" ] && curl -s -m 3 -H "x-sync-key: $K" http://127.0.0.1:4100/status | "$B/node" -e 'let t="";process.stdin.on("data",d=>t+=d).on("end",()=>{try{const s=JSON.parse(t);for(const[f,v]of Object.entries(s.files))console.log("Panel file "+f+": up to change "+v.applied+(v.at?" ("+v.at+")":""))}catch{console.log("Mirror agent not running here")}})'
  exit 0
fi

if [ "$SUB" = pair ]; then
  say "Pair the shop server. On the shop PC, open Desktop > Bike Surgeon shop key.txt, copy its ONE line, paste it here and press Enter."
  read -r -p "Shop key line: " LINE
  LINE=$(printf '%s' "$LINE" | tr -d '\r')
  [[ "$LINE" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]{60,}\ bs-shop@ ]] || { say "That is not the shop key line (it starts with ssh-ed25519 and ends with bs-shop@...). Nothing changed."; exit 1; }
  # MySQL: what the copy both ways needs (binlog on, its own server id, statement-style changes so stock +/- adds up on both
  # sides, every new row id EVEN here and ODD at the shop so they never clash)
  LB=$(sq "SELECT @@log_bin"); SID=$(sq "SELECT @@server_id")
  if [ "$LB" != 1 ]; then
    say "MySQL here does not keep a change log (binlog), which the copy needs. It needs one MySQL restart (the sites wait ~5 seconds)."
    read -r -p "Type YES to switch it on and restart MySQL now: " Y; [ "$Y" = YES ] || { say "Nothing changed."; exit 1; }
    D=/etc/mysql/mysql.conf.d; [ -d "$D" ] || D=/etc/mysql/conf.d; [ $MARIA = 1 ] && [ -d /etc/mysql/mariadb.conf.d ] && D=/etc/mysql/mariadb.conf.d
    # CloudPanel's own MySQL file switches the log off (disable_log_bin): that line is put out (a copy of the file first)
    for f in $(grep -rlE '^[[:space:]]*disable[-_]log[-_]bin' /etc/mysql/ 2>/dev/null); do cp -p "$f" "$f.before-bike-surgeon-shop"; sed -i -E 's/^([[:space:]]*disable[-_]log[-_]bin)/# \1   (Bike Surgeon shop server, 16 Dec)/' "$f"; done
    printf '[mysqld]\nlog_bin = mysql-bin\nserver_id = 1\nbinlog_format = MIXED\nbinlog_expire_logs_seconds = 1209600\n' > "$D/zz-bike-surgeon-shop.cnf"
    [ $MARIA = 1 ] && sed -i 's/^binlog_expire_logs_seconds.*/expire_logs_days = 14/' "$D/zz-bike-surgeon-shop.cnf"
    systemctl restart mysql 2>/dev/null || systemctl restart mariadb || { say "FAILED  MySQL restart. Send me a screenshot."; exit 1; }
    sleep 3; [ "$(sq 'SELECT @@log_bin')" = 1 ] || { say "FAILED  the change log is still off. Send me a screenshot."; exit 1; }
  fi
  [ "$SID" = 0 ] && sq "SET PERSIST server_id = 1" >/dev/null 2>&1
  if [ $MARIA = 1 ]; then sq "SET GLOBAL binlog_format = 'MIXED'" >/dev/null; else sq "SET PERSIST binlog_format = 'MIXED'" >/dev/null 2>&1; fi
  # the ids are made even here only when the copy goes live (shop live), not now
  # the copy logins (one for the shop to read this server's changes; the shop makes its own the other way)
  RP=$(getv REPL_PASS); [ -n "$RP" ] || { RP=$(rnd); setv REPL_PASS "$RP"; }
  if [ $MARIA = 1 ]; then IDW="IDENTIFIED BY"; else IDW="IDENTIFIED WITH caching_sha2_password BY"; fi
  sq "CREATE USER IF NOT EXISTS 'bs_shoprepl'@'127.0.0.1' $IDW '$RP'; ALTER USER 'bs_shoprepl'@'127.0.0.1' $IDW '$RP';
      GRANT REPLICATION SLAVE, REPLICATION CLIENT ON *.* TO 'bs_shoprepl'@'127.0.0.1';" >/dev/null || { say "FAILED  MySQL copy login. Nothing else changed."; exit 1; }
  K=$(getv SYNC_KEY); [ -n "$K" ] || { K=$(rnd)$(rnd); setv SYNC_KEY "$K"; }
  setv DB_BS "$DBBS"; setv DB_ML "$DBML"
  # the shop's login: only its tunnel (fixed ports) and the gate (kit, a status line); no shell
  id "$U" >/dev/null 2>&1 || useradd -m -s /bin/bash "$U"
  install -d -m 700 -o "$U" -g "$U" /home/$U/.ssh
  echo "restrict,port-forwarding,permitopen=\"127.0.0.1:3306\",permitopen=\"127.0.0.1:4100\",permitlisten=\"127.0.0.1:4022\",permitlisten=\"127.0.0.1:4102\",permitlisten=\"127.0.0.1:4306\",permitlisten=\"127.0.0.1:4222\",command=\"sudo -n $GATE\" $LINE" > /home/$U/.ssh/authorized_keys
  chown "$U:$U" /home/$U/.ssh/authorized_keys; chmod 600 /home/$U/.ssh/authorized_keys
  install -m 755 "$SH/online-gate.sh" "$GATE"; install -m 700 "$SH/online-kit.sh" "$KIT"
  printf 'Defaults!%s env_keep += "SSH_ORIGINAL_COMMAND"\n%s ALL=(root) NOPASSWD: %s\n' "$GATE" "$U" "$GATE" > /etc/sudoers.d/bs-shop; chmod 440 /etc/sudoers.d/bs-shop
  visudo -cf /etc/sudoers.d/bs-shop >/dev/null || { rm -f /etc/sudoers.d/bs-shop; say "FAILED  sudo rule. Send me a screenshot."; exit 1; }
  # this root's key: the update here also updates the shop server (through the tunnel, port 4222 here)
  [ -f /root/.ssh/id_ed25519 ] || ssh-keygen -q -t ed25519 -N '' -C "bs-online-root" -f /root/.ssh/id_ed25519
  IP=$(curl -s -m 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')
  SP=$(sshd -T 2>/dev/null | awk '/^port /{print $2; exit}')
  say "        (the shop PC reaches this server at $IP port ${SP:-22}: the ssh port must be open in CloudPanel > Security for it)"
  say "OK      shop server paired. On the shop PC the setup goes on by itself (it copies today's data: a TEST copy,"
  say "        nothing goes back to this server until  bash /root/bs-erp-update.sh shop live)."
  say "        Check any time:  bash /root/bs-erp-update.sh shop status"
  exit 0
fi

shop_ssh() { ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 -p 4222 root@127.0.0.1 "$@"; }

if [ "$SUB" = live ]; then
  [ -f "$CONF" ] || { say "Pair the shop server first:  bash /root/bs-erp-update.sh shop"; exit 1; }
  shop_ssh true 2>/dev/null || { say "The shop server is not linked now (shop PC or its internet off). Nothing changed."; exit 1; }
  say "From now on bills, stock, job cards and Moto Lab are made at the shop server. Here (online) everything shows as now;"
  say "a change made here goes to the shop. While the shop server cannot be reached, this site only shows."
  say "For about 2 minutes now changes wait (a fresh copy of everything goes to the shop)."
  read -r -p "Type YES to go live: " Y; [ "$Y" = YES ] || { say "Nothing changed."; exit 1; }
  # 1. the online front door: changes go to the shop from now (they get 'try again in a minute' until the shop is ready)
  K=$(getv SYNC_KEY)
  fdenv SHOP_MODE online; fdenv SHOP_URL http://127.0.0.1:4022; fdenv SYNC_URL http://127.0.0.1:4100; fdenv SHOP_SYNC_URL http://127.0.0.1:4102; fdenv SYNC_KEY "$K"
  mirror 1
  # 2. new rows: even ids here, odd at the shop (set before the copy, so nothing made here after it can clash)
  if [ $MARIA = 1 ]; then sq "SET GLOBAL auto_increment_increment = 2; SET GLOBAL auto_increment_offset = 2" >/dev/null
    D=/etc/mysql/mariadb.conf.d; [ -d $D ] || D=/etc/mysql/conf.d; printf '[mysqld]\nauto_increment_increment = 2\nauto_increment_offset = 2\nbinlog_format = MIXED\n' > $D/zz-bike-surgeon-ids.cnf
  else sq "SET PERSIST auto_increment_increment = 2; SET PERSIST auto_increment_offset = 2" >/dev/null; fi
  # 3. the shop takes a fresh copy (MySQL from its exact place in the change log, every panel file) and starts both ways;
  #    it answers with the place in ITS change log from where this server copies the shop's changes
  say "== Fresh copy to the shop (this takes a few minutes; keep this window open)"
  OUT=$(shop_ssh "bs-shop live" 2>&1 | tee /dev/stderr | tail -1)
  case "$OUT" in FROM\ *) ;; *) say "FAILED  the shop's fresh copy. Everything is still here: run  bash /root/bs-erp-update.sh shop off"; exit 1;; esac
  set -- $OUT; FILE=$2; POS=$3; SP=$4
  # 4. this server copies the shop's changes (only the two databases)
  F="REPLICATE_WILD_DO_TABLE = ('$DBBS.%'$( [ -n "$DBML" ] && echo ", '$DBML.%'"))"
  if [ $MARIA = 1 ]; then
    sq "STOP SLAVE; CHANGE MASTER TO MASTER_HOST='127.0.0.1', MASTER_PORT=4306, MASTER_USER='bs_shoprepl', MASTER_PASSWORD='$SP', MASTER_LOG_FILE='$FILE', MASTER_LOG_POS=$POS, MASTER_CONNECT_RETRY=10;
        SET GLOBAL replicate_wild_do_table='$DBBS.%$( [ -n "$DBML" ] && echo ",$DBML.%")'; START SLAVE;" >/dev/null
  else
    sq "STOP REPLICA; CHANGE REPLICATION SOURCE TO SOURCE_HOST='127.0.0.1', SOURCE_PORT=4306, SOURCE_USER='bs_shoprepl', SOURCE_PASSWORD='$SP', SOURCE_LOG_FILE='$FILE', SOURCE_LOG_POS=$POS, SOURCE_CONNECT_RETRY=10, GET_SOURCE_PUBLIC_KEY=1;
        CHANGE REPLICATION FILTER $F; START REPLICA;" >/dev/null
  fi
  # 5. the mirror agent here (the panels' own files, from the shop)
  setv LIVE 1; setv LIVE_AT "$(date '+%F %T')"
  bash "$SH/online-agent.sh" start "$K" || { say "FAILED  the mirror agent. Run  bash /root/bs-erp-update.sh shop off"; exit 1; }
  sleep 5; say "Copy from the shop: $(repl_status)"
  say "LIVE    the shop server is where changes are made. Online shows everything. Check:  bash /root/bs-erp-update.sh shop status"
  exit 0
fi

if [ "$SUB" = off ]; then
  say "Back to the way before: everything here, the shop server only a copy. The shop's last changes are taken first."
  read -r -p "Type YES: " Y; [ "$Y" = YES ] || { say "Nothing changed."; exit 1; }
  shop_ssh "bs-shop off" 2>/dev/null && sleep 5 || say "(The shop server cannot be reached: its changes since it went off line stay there; tell me.)"
  if [ $MARIA = 1 ]; then sq "STOP SLAVE" >/dev/null; else sq "STOP REPLICA" >/dev/null; fi
  bash "$SH/online-agent.sh" stop
  fdenv SHOP_MODE ''; mirror 0
  setv LIVE 0
  say "OK      everything is here again (online), as before."
  exit 0
fi
say "Unknown: shop $SUB (use: shop, shop status, shop live, shop off). Nothing changed."; exit 1
