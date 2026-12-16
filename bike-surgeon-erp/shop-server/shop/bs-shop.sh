#!/bin/bash
# Bike Surgeon SHOP SERVER (Sam 16 Dec: the counters work without internet). Runs as root inside the shop PC's Linux
# (WSL2 on Windows 11; the Windows installer puts it there and starts it with the PC). Installed as /usr/local/bin/bs-shop.
#   bs-shop setup     first time: the key line for the online server, waits for the pairing, copies today's data (a TEST
#                     copy: nothing goes back online), starts everything
#   bs-shop status    what runs, the link, the copies
#   bs-shop live      (the online server runs it on the test day: bash /root/bs-erp-update.sh shop live) fresh copy, both ways
#   bs-shop off       (the online server runs it: shop off) the last changes go up, then this is only a copy again
#   bs-shop update    the newest code (the online update runs it here too once live)
set -u
REPO_RAW=${REPO_RAW:-https://raw.githubusercontent.com/samkhazi/bike-pharma-app/refs/heads/claude/project-thread-h8veno/bike-surgeon-erp}
REPO_URL=${REPO_URL:-https://github.com/samkhazi/bike-pharma-app.git}
BRANCH=${BRANCH:-claude/project-thread-h8veno}
V=/var/lib/bs-shop; CONF=$V/shop.env; KEYF=/root/.ssh/bs_shop_ed25519
SRC=$V/src
say() { printf '%s\n' "$*"; }
getv() { [ -f "$CONF" ] && grep "^$1=" "$CONF" | tail -1 | cut -d= -f2- || true; }
setv() { install -d -m 700 $V; touch "$CONF"; chmod 600 "$CONF"; { grep -v "^$1=" "$CONF" || true; echo "$1=$2"; } > "$CONF.n" && mv "$CONF.n" "$CONF"; }
[ "$(id -u)" = 0 ] || { say "Run as root."; exit 1; }
SUB=${1:-status}
ONLINE() { getv ONLINE_HOST; }
ossh() { ssh -i $KEYF -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=15 -o ServerAliveInterval=15 -p "$(getv ONLINE_PORT)" bsshop@"$(ONLINE)" "$@"; }
sq() { mysql -uroot -N -B -e "$1"; }
nodebin() { ls -d /home/bikesurgeon-panel/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1; }

code() {   # this folder's newest code from GitHub (the shop's own scripts + sync agent)
  if [ -d $SRC/.git ]; then git -C $SRC fetch -q --depth 1 origin "$BRANCH" && git -C $SRC reset -q --hard FETCH_HEAD
  else rm -rf $SRC && git clone -q --depth 1 --branch "$BRANCH" "$REPO_URL" $SRC; fi
}

packages() {
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq >/dev/null
  apt-get install -y -qq openssh-server autossh rsync curl ca-certificates git sqlite3 jq >/dev/null || return 1
  # this Linux's own ssh (only for the online server's update, through the tunnel): port 2222, only on 127.0.0.1
  printf 'Port 2222\nListenAddress 127.0.0.1\nPasswordAuthentication no\nPermitRootLogin prohibit-password\n' > /etc/ssh/sshd_config.d/bs-shop.conf
  systemctl enable --now ssh >/dev/null 2>&1; systemctl restart ssh
}

mysql_install() {   # the same MySQL as online (a copy only works from the same or an older version)
  local ver=$1
  command -v mysqld >/dev/null && return 0
  case "$ver" in
    *MariaDB*) apt-get install -y -qq mariadb-server >/dev/null;;
    8.0.*) apt-get install -y -qq mysql-server-8.0 >/dev/null;;
    *) # 8.4 or newer: MySQL's own package list
       curl -fsSL https://repo.mysql.com/RPM-GPG-KEY-mysql-2023 | gpg --dearmor -o /usr/share/keyrings/mysql.gpg
       echo "deb [signed-by=/usr/share/keyrings/mysql.gpg] http://repo.mysql.com/apt/ubuntu $(. /etc/os-release; echo $VERSION_CODENAME) mysql-8.4-lts" > /etc/apt/sources.list.d/mysql.list
       apt-get update -qq >/dev/null && apt-get install -y -qq mysql-server >/dev/null;;
  esac
}
mysql_config() {
  local D=/etc/mysql/mysql.conf.d; [ -d $D ] || D=/etc/mysql/mariadb.conf.d; [ -d $D ] || D=/etc/mysql/conf.d
  # server 2, its change log (for the online copy), statement-style (stock +/- adds up), ODD new ids here (even online)
  printf '[mysqld]\nserver_id = 2\nlog_bin = mysql-bin\nbinlog_format = MIXED\nauto_increment_increment = 2\nauto_increment_offset = 1\nbind_address = 127.0.0.1\nskip_replica_start = ON\nmax_allowed_packet = 256M\n' > $D/zz-bike-surgeon-shop.cnf
  mysqld --version | grep -qi mariadb && sed -i 's/^skip_replica_start.*/skip_slave_start = ON/' $D/zz-bike-surgeon-shop.cnf
  systemctl enable mysql >/dev/null 2>&1 || systemctl enable mariadb >/dev/null 2>&1
  systemctl restart mysql 2>/dev/null || systemctl restart mariadb
}

kit() {   # today's copy from the online server -> $V/kit (the old one kept until the new one is complete)
  say "== Copying today's data from the online server (a few minutes)"
  rm -rf $V/kit.new && mkdir -p $V/kit.new
  ossh kit | tar -xzf - -C $V/kit.new || { say "FAILED  the copy did not come complete. Try again:  bs-shop $SUB"; return 1; }
  [ -f $V/kit.new/kit/meta.env ] || { say "FAILED  the copy has no meta.env"; return 1; }
  rm -rf $V/kit && mv $V/kit.new $V/kit
}

homes() {   # the panels' folders as online (same users, same places), their SQLite files from the clean snapshots
  for u in bikesurgeon-panel bikesurgeon-inventory bill-renderer; do
    [ -d $V/kit/home/$u ] || continue
    id "$u" >/dev/null 2>&1 || useradd -m -s /bin/bash "$u"
    rsync -a --delete --exclude='.pm2/logs/' --exclude='*.db' --exclude='*.db-wal' --exclude='*.db-shm' --exclude='*.sqlite' $V/kit/home/$u/ /home/$u/
    chown -R "$u:$u" /home/$u
  done
  while read -r f; do
    [ -f "$V/kit/kit/snap$f" ] || continue
    rm -f "$f-wal" "$f-shm"; install -D -m 600 "$V/kit/kit/snap$f" "$f"; chown "$(stat -c %U "$(dirname "$f")"):" "$f"
  done < $V/kit/kit/sqlite-files.txt
}

apps() {   # every panel as online (pm2 of each user, started with the Linux; the shop's own .env lines)
  local B; B=$(nodebin); [ -n "$B" ] || { say "FAILED  node of the panels not found in the copy"; return 1; }
  for u in bikesurgeon-panel bikesurgeon-inventory; do
    local J=$V/kit/kit/pm2-$u.json; [ -s "$J" ] || continue
    # an ecosystem file from the online list: name, script, folder, arguments, the app's own env lines
    "$B/node" -e '
      const L = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8").replace(/^[^\[]*/, ""));
      const skip = /^(PM2_|pm_|NODE_APP_INSTANCE|SSH_|SUDO_|_|PWD$|OLDPWD$|SHLVL$|TERM|LS_COLORS|MAIL$|LOGNAME$|USER$|HOME$|SHELL$)/;
      const apps = L.map(a => { const e = a.pm2_env || {}; const env = {};
        for (const [k, v] of Object.entries(e.env || {})) if (!skip.test(k) && typeof v !== "object") env[k] = String(v);
        return { name: a.name, script: e.pm_exec_path, cwd: e.pm_cwd, args: e.args || [], node_args: e.node_args || [],
          interpreter: e.exec_interpreter === "node" ? undefined : e.exec_interpreter, env, autorestart: true }; });
      console.log("module.exports = " + JSON.stringify({ apps }, null, 1));' "$J" > /home/$u/bs-shop.ecosystem.config.js
    chown "$u:" /home/$u/bs-shop.ecosystem.config.js
    local UB; UB=$(ls -d /home/$u/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1); [ -n "$UB" ] || UB=$B
    su - "$u" -c "export PATH=$UB:\$PATH; npx pm2 delete all >/dev/null 2>&1; npx pm2 start ~/bs-shop.ecosystem.config.js >/dev/null && npx pm2 save >/dev/null" || say "FAILED  starting the panels of $u"
    # pm2 starts with the Linux
    env PATH="$UB:$PATH" "$UB/npx" pm2 startup systemd -u "$u" --hp /home/$u >/dev/null 2>&1
  done
}

fdenv() {   # a line of the front door's .env (the front door folder from the copy)
  local F; F=$(ls -d /home/bikesurgeon-panel/htdocs/*/front-door 2>/dev/null | head -1)/.env
  [ -f "$F" ] || return 0
  { grep -v "^$1=" "$F" || true; echo "$1=$2"; } > "$F.n" && cat "$F.n" > "$F" && rm -f "$F.n"
}
penv() {   # a line in EVERY panel's .env (admin, the portals, inventory)
  local f; for f in /home/bikesurgeon-panel/htdocs/*/.env /home/bikesurgeon-panel/htdocs/*/portals/*/.env /home/bikesurgeon-inventory/htdocs/*/.env; do
    [ -f "$f" ] || continue; { grep -v "^$1=" "$f" || true; echo "$1=$2"; } > "$f.n" && cat "$f.n" > "$f"; rm -f "$f.n"; done
}
penvget() { grep -h "^$1=" /home/bikesurgeon-panel/htdocs/*/.env /home/bikesurgeon-panel/htdocs/*/portals/*/.env 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"'"'"' \r'; }
# the shop's own settings of the panels: WhatsApp + SMS through the shop's queue, the picture and photo folders here
shopenv() {
  penv SMARTPING_API_URL http://127.0.0.1:4110/wa; penv FAST2SMS_URL http://127.0.0.1:4110/sms
  local d; for d in "$(penvget BILL_WA_DIR)" /home/bikesurgeon-billing/htdocs/billing.bikesurgeon.online/bills "$(penvget JC_PHOTO_DIR)"; do
    [ -n "$d" ] && [ ! -d "$d" ] && install -d -o bikesurgeon-panel -g bikesurgeon-panel "$d"; done
  fdenv SHOP_MODE shop; fdenv COOKIE_SECURE 0; fdenv SYNC_URL http://127.0.0.1:4100; fdenv SYNC_KEY "$(getv SYNC_KEY)"
}
# the folders whose new files go online (pictures, photos, uploads; never a database or the code)
filedirs() {
  local d; for d in "$(penvget BILL_WA_DIR)" /home/bikesurgeon-billing/htdocs/billing.bikesurgeon.online/bills "$(penvget JC_PHOTO_DIR)"; do [ -n "$d" ] && [ -d "$d" ] && echo "$d"; done
  find /home/bikesurgeon-panel/htdocs /home/bikesurgeon-inventory/htdocs -path '*/node_modules' -prune -o -type d \( -name uploads -o -name files -o -name photos -o -name bills -o -name vendor-bills \) -print 2>/dev/null
}
files_up() {
  local d; filedirs | sort -u | while read -r d; do
    rsync -rlt --update --exclude='*.db' --exclude='*.db-*' --exclude='*.sqlite*' --exclude='.env' \
      -e "ssh -i $KEYF -o BatchMode=yes -o ConnectTimeout=15 -p $(getv ONLINE_PORT)" "$d/" "bsshop@$(getv ONLINE_HOST):$d/" 2>/dev/null || return 1
  done
}
files_timer() {   # $1 on|off: every minute while live
  if [ "$1" = off ]; then systemctl disable --now bs-shop-files.timer >/dev/null 2>&1; return 0; fi
  printf '[Unit]\nDescription=Bike Surgeon shop files to the online server\n[Service]\nType=oneshot\nExecStart=/usr/local/bin/bs-shop files\n' > /etc/systemd/system/bs-shop-files.service
  printf '[Unit]\nDescription=Bike Surgeon shop files every minute\n[Timer]\nOnBootSec=60\nOnUnitActiveSec=60\n[Install]\nWantedBy=timers.target\n' > /etc/systemd/system/bs-shop-files.timer
  systemctl daemon-reload; systemctl enable --now bs-shop-files.timer >/dev/null 2>&1
}
code_timer() {   # the newest code from the online server, checked every 15 minutes (and after each boot)
  printf '[Unit]\nDescription=Bike Surgeon shop server code from the online server\n[Service]\nType=oneshot\nExecStart=/usr/local/bin/bs-shop code\n' > /etc/systemd/system/bs-shop-code.service
  printf '[Unit]\nDescription=Bike Surgeon shop code check\n[Timer]\nOnBootSec=120\nOnUnitActiveSec=900\n[Install]\nWantedBy=timers.target\n' > /etc/systemd/system/bs-shop-code.timer
  systemctl daemon-reload; systemctl enable --now bs-shop-code.timer >/dev/null 2>&1
}
restart_front() { local B; B=$(nodebin); su - bikesurgeon-panel -c "export PATH=$B:\$PATH; npx pm2 restart front-door >/dev/null 2>&1"; }

tunnel() {   # one ssh link to the online server, kept up by itself: MySQL both ways, the mirror agent, the front door, ssh
  cat > /etc/systemd/system/bs-shop-tunnel.service <<UNIT
[Unit]
Description=Bike Surgeon shop server link to the online server
After=network-online.target
[Service]
Environment=AUTOSSH_GATETIME=0
ExecStart=/usr/bin/autossh -M 0 -N -i $KEYF -p $(getv ONLINE_PORT) -o ServerAliveInterval=10 -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes -o StrictHostKeyChecking=accept-new -L 127.0.0.1:3307:127.0.0.1:3306 -L 127.0.0.1:4101:127.0.0.1:4100 -R 127.0.0.1:4022:127.0.0.1:3022 -R 127.0.0.1:4102:127.0.0.1:4100 -R 127.0.0.1:4306:127.0.0.1:3306 -R 127.0.0.1:4222:127.0.0.1:2222 bsshop@$(getv ONLINE_HOST)
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload; systemctl enable --now bs-shop-tunnel >/dev/null 2>&1; systemctl restart bs-shop-tunnel
}

agent() {   # $1 = on (live: panel files up, WhatsApp sent) | test (only the WhatsApp queue, nothing sent) | off
  if [ "$1" = off ]; then systemctl disable --now bs-shop-sync >/dev/null 2>&1; return 0; fi
  local PUSH=1; [ "$1" = test ] && PUSH=0
  install -d -m 700 /opt/bs-shop-sync && cp $SRC/bike-surgeon-erp/shop-server/sync/*.js /opt/bs-shop-sync/
  local FILES; FILES=$(while read -r f; do printf '%s=%s;' "$f" "$f"; done < $V/kit/kit/sqlite-files.txt)
  (umask 077; printf 'SYNC_ROLE=shop\nSYNC_PORT=4100\nSYNC_PEER=http://127.0.0.1:4101\nSYNC_KEY=%s\nSYNC_FILES=%s\nSYNC_PUSH=%s\nOUTBOX_SEND=%s\nOUTBOX_DB=%s\n' "$(getv SYNC_KEY)" "$FILES" $PUSH $PUSH $V/outbox.db > $V/agent.env)
  cat > /etc/systemd/system/bs-shop-sync.service <<UNIT
[Unit]
Description=Bike Surgeon shop server: panel files to the online mirror
After=network.target
[Service]
EnvironmentFile=$V/agent.env
ExecStart=$(nodebin)/node --disable-warning=ExperimentalWarning /opt/bs-shop-sync/agent.js
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload; systemctl enable --now bs-shop-sync >/dev/null 2>&1; systemctl restart bs-shop-sync
}

import_db() {   # the copy's databases and logins into this MySQL (not into its change log: the online server has them already)
  local M=$V/kit/kit/mysql
  . <(grep -E '^(DB_BS|DB_ML)=' $V/kit/kit/meta.env)
  sq "STOP REPLICA" >/dev/null 2>&1 || sq "STOP SLAVE" >/dev/null 2>&1
  { echo "SET sql_log_bin = 0;"; echo "DROP DATABASE IF EXISTS \`$DB_BS\`;"; [ -n "${DB_ML:-}" ] && echo "DROP DATABASE IF EXISTS \`$DB_ML\`;"; cat $M/data.sql; } | mysql -uroot || return 1
  { echo "SET sql_log_bin = 0;"; cat $M/users.sql; echo "FLUSH PRIVILEGES;"; } | mysql -uroot -f 2>/dev/null
  return 0
}
online_from() {   # this MySQL copies the online server's changes from the copy's exact place (through the tunnel, port 3307)
  local L F P RP; L=$(grep -m1 -E "CHANGE (MASTER|REPLICATION SOURCE) TO" $V/kit/kit/mysql/data.sql)
  F=$(echo "$L" | grep -oE "_LOG_FILE='[^']+'" | cut -d"'" -f2); P=$(echo "$L" | grep -oE "_LOG_POS=[0-9]+" | cut -d= -f2)
  [ -n "$F" ] && [ -n "$P" ] || { say "FAILED  the copy has no change log place"; return 1; }
  RP=$(grep '^REPL_PASS=' $V/kit/kit/meta.env | cut -d= -f2-)
  . <(grep -E '^(DB_BS|DB_ML)=' $V/kit/kit/meta.env)
  if mysqld --version | grep -qi mariadb; then
    sq "CHANGE MASTER TO MASTER_HOST='127.0.0.1', MASTER_PORT=3307, MASTER_USER='bs_shoprepl', MASTER_PASSWORD='$RP', MASTER_LOG_FILE='$F', MASTER_LOG_POS=$P, MASTER_CONNECT_RETRY=10;
        SET GLOBAL replicate_wild_do_table='$DB_BS.%${DB_ML:+,$DB_ML.%}'; START SLAVE;"
  else
    sq "CHANGE REPLICATION SOURCE TO SOURCE_HOST='127.0.0.1', SOURCE_PORT=3307, SOURCE_USER='bs_shoprepl', SOURCE_PASSWORD='$RP', SOURCE_LOG_FILE='$F', SOURCE_LOG_POS=$P, SOURCE_CONNECT_RETRY=10, GET_SOURCE_PUBLIC_KEY=1;
        CHANGE REPLICATION FILTER REPLICATE_WILD_DO_TABLE = ('$DB_BS.%'${DB_ML:+, '$DB_ML.%'}); START REPLICA;"
  fi
}

case "$SUB" in
setup)
  install -d -m 700 $V
  say "== Bike Surgeon shop server setup"
  packages || { say "FAILED  installing the Linux packages (is the internet on?). Run again:  bs-shop setup"; exit 1; }
  code || { say "FAILED  code from GitHub. Run again:  bs-shop setup"; exit 1; }
  install -m 755 $SRC/bike-surgeon-erp/shop-server/shop/bs-shop.sh /usr/local/bin/bs-shop
  [ -f $KEYF ] || ssh-keygen -q -t ed25519 -N '' -C "bs-shop@$(hostname)" -f $KEYF
  [ -n "$(getv ONLINE_HOST)" ] || setv ONLINE_HOST "${BS_ONLINE_HOST:-panel.bikesurgeon.online}"
  [ -n "$(getv ONLINE_PORT)" ] || setv ONLINE_PORT "${BS_ONLINE_PORT:-22}"
  # can this PC reach the online server's ssh? (an unpaired key is refused = reachable)
  until R=$(ossh ping 2>&1); echo "$R" | grep -qE 'pong|Permission denied'; do
    say "The online server $(getv ONLINE_HOST) (port $(getv ONLINE_PORT)) does not answer from here."
    say "Type the online server's IP address (CloudPanel shows it; or the line  shop  printed on the online server):"
    read -r IP; IP=$(echo "$IP" | tr -d ' \r'); [ -n "$IP" ] && setv ONLINE_HOST "${IP%%:*}"; [[ "$IP" == *:* ]] && setv ONLINE_PORT "${IP##*:}"
  done
  KL=$(cat $KEYF.pub)
  [ -n "${BS_KEY_FILE:-}" ] && printf '%s\r\n' "$KL" > "$BS_KEY_FILE"
  say ""; say "Shop key line (also on the Desktop: Bike Surgeon shop key.txt):"; say "$KL"; say ""
  say "On the ONLINE server as root:  bash /root/bs-erp-update.sh shop   and paste that line. This waits for it..."
  until [ "$(ossh ping 2>/dev/null)" = pong ]; do sleep 20; done
  say "OK      paired with the online server"
  kit || exit 1
  . <(grep -E '^(MYSQL_VERSION|SYNC_KEY|ONLINE_ROOT_KEY)=' $V/kit/kit/meta.env)
  setv SYNC_KEY "$SYNC_KEY"; setv LIVE 0
  install -d -m 700 /root/.ssh; touch /root/.ssh/authorized_keys
  grep -qF "$ONLINE_ROOT_KEY" /root/.ssh/authorized_keys || echo "from=\"127.0.0.1,::1\" $ONLINE_ROOT_KEY" >> /root/.ssh/authorized_keys
  say "== MySQL ($MYSQL_VERSION)"; mysql_install "$MYSQL_VERSION" && mysql_config || { say "FAILED  MySQL install"; exit 1; }
  import_db || { say "FAILED  database import"; exit 1; }
  RPS=$(getv SHOP_REPL_PASS); [ -n "$RPS" ] || { RPS=$(openssl rand -hex 24); setv SHOP_REPL_PASS "$RPS"; }
  if mysqld --version | grep -qi mariadb; then IDW="IDENTIFIED BY"; else IDW="IDENTIFIED WITH caching_sha2_password BY"; fi
  sq "SET sql_log_bin = 0; CREATE USER IF NOT EXISTS 'bs_shoprepl'@'127.0.0.1' $IDW '$RPS'; ALTER USER 'bs_shoprepl'@'127.0.0.1' $IDW '$RPS'; GRANT REPLICATION SLAVE, REPLICATION CLIENT ON *.* TO 'bs_shoprepl'@'127.0.0.1';"
  say "== The panels"; homes; shopenv; apps
  tunnel; agent test; code_timer
  say ""
  say "DONE    the shop server runs (a TEST copy of today's data: try it on the counter PCs with the Bike Surgeon app;"
  say "        nothing goes back online). The test day: on the online server  bash /root/bs-erp-update.sh shop live"
  ;;
live)
  code; install -m 755 $SRC/bike-surgeon-erp/shop-server/shop/bs-shop.sh /usr/local/bin/bs-shop
  kit || exit 1
  B=$(nodebin); for u in bikesurgeon-panel bikesurgeon-inventory; do su - "$u" -c "export PATH=$B:\$PATH; npx pm2 stop all >/dev/null 2>&1"; done
  import_db || { say "FAILED  database import"; exit 1; }
  homes; shopenv; for f in /home/bikesurgeon-panel/htdocs/*/.env /home/bikesurgeon-panel/htdocs/*/portals/*/.env /home/bikesurgeon-inventory/htdocs/*/.env; do [ -f "$f" ] && sed -i '/^BS_MIRROR=/d' "$f"; done
  # this server's place in its own change log NOW (after the import, which is not in it): the online server copies from here
  if mysqld --version | grep -qi mariadb; then S=$(sq "SHOW MASTER STATUS"); else S=$(sq "SHOW BINARY LOG STATUS" 2>/dev/null || sq "SHOW MASTER STATUS"); fi
  FILE=$(echo "$S" | awk '{print $1}'); POS=$(echo "$S" | awk '{print $2}')
  online_from || exit 1
  rm -f $V/outbox.db $V/outbox.db-*   # the test copy's messages are never sent
  apps; agent on; files_timer on; setv LIVE 1
  echo "FROM $FILE $POS $(getv SHOP_REPL_PASS)"
  ;;
off)
  # the last panel-file changes up (the agent sends at once), then only a copy again
  for i in $(seq 1 20); do curl -s -m 2 -H "x-sync-key: $(getv SYNC_KEY)" http://127.0.0.1:4100/status | jq -e '[.files[] | .waiting] | add == 0' >/dev/null 2>&1 && break; sleep 1; done
  files_up; files_timer off; agent test; sq "STOP REPLICA" >/dev/null 2>&1 || sq "STOP SLAVE" >/dev/null 2>&1; setv LIVE 0
  say "OK      the shop server is only a copy now"
  ;;
files) [ "$(getv LIVE)" = 1 ] && files_up;;
code)   # the online server's code, when it is newer (the update there calls this; a timer asks every 15 minutes too)
  VNOW=$(ossh codever 2>/dev/null | tr '\n' ' '); [ -n "$VNOW" ] || { say "online server not reachable"; exit 1; }
  [ "$VNOW" = "$(getv CODE_VER)" ] && [ "${2:-}" != force ] && { say "OK      code already the newest"; exit 0; }
  rm -rf $V/code.new && mkdir -p $V/code.new && ossh code | tar -xzf - -C $V/code.new || { say "FAILED  code copy"; exit 1; }
  for u in bikesurgeon-panel bikesurgeon-inventory bill-renderer; do
    [ -d $V/code.new/home/$u ] || continue
    rsync -a $V/code.new/home/$u/ /home/$u/ && chown -R "$u:" /home/$u
  done
  rm -rf $V/code.new
  shopenv   # the .env files are the online ones now: the shop's own lines again, never BS_MIRROR here
  for f in /home/bikesurgeon-panel/htdocs/*/.env /home/bikesurgeon-panel/htdocs/*/portals/*/.env /home/bikesurgeon-inventory/htdocs/*/.env; do [ -f "$f" ] && sed -i '/^BS_MIRROR=/d' "$f"; done
  B=$(nodebin); for u in bikesurgeon-panel bikesurgeon-inventory; do
    UB=$(ls -d /home/$u/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1); [ -n "$UB" ] || UB=$B
    su - "$u" -c "export PATH=$UB:\$PATH; npx pm2 restart all >/dev/null 2>&1"; done
  setv CODE_VER "$VNOW"; code >/dev/null 2>&1 && install -m 755 $SRC/bike-surgeon-erp/shop-server/shop/bs-shop.sh /usr/local/bin/bs-shop
  if [ "$(getv LIVE)" = 1 ]; then agent on; else agent test; fi
  say "OK      shop server has the newest code";;
update)
  code && install -m 755 $SRC/bike-surgeon-erp/shop-server/shop/bs-shop.sh /usr/local/bin/bs-shop
  if [ "$(getv LIVE)" = 1 ]; then agent on; else agent test; fi
  say "OK      shop scripts up to date"
  ;;
status)
  say "Mode: $([ "$(getv LIVE)" = 1 ] && echo 'LIVE (changes are made here)' || echo 'TEST copy')"
  systemctl is-active --quiet bs-shop-tunnel && [ "$(ossh ping 2>/dev/null)" = pong ] && say "OK      online server linked" || say "--      online server not linked (internet off?): the counters keep working"
  curl -s -m 2 http://127.0.0.1:4110/status | jq -r '"WhatsApp/SMS waiting: \(.waiting)" + (if .failedToday > 0 then ", failed today: \(.failedToday)" else "" end)' 2>/dev/null
  for s in mysql bs-shop-sync; do systemctl is-active --quiet $s && say "OK      $s" || say "--      $s not running"; done
  curl -s -m 3 http://127.0.0.1:3022/healthz | grep -q ok && say "OK      front door (the app's address: http://$(hostname -I | awk '{print $1}'):3022)" || say "--      front door not answering"
  ;;
*) say "Unknown: $SUB (setup, status, live, off, update)"; exit 1;;
esac
