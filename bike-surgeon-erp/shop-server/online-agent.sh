#!/bin/bash
# The mirror agent on the online server (root, systemd): the panels' own SQLite files get the shop's changes.
#   online-agent.sh start <key>   |   online-agent.sh stop
set -u
SH=$(cd "$(dirname "$0")" && pwd)
N=$(ls -d /home/bikesurgeon-panel/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)/node
E=/root/.bs-shop-agent.env
if [ "${1:-}" = stop ]; then systemctl disable --now bs-shop-mirror >/dev/null 2>&1; exit 0; fi
K=${2:?key}
FILES=$(find /home/bikesurgeon-panel /home/bikesurgeon-inventory -path '*/node_modules' -prune -o -type f \( -name '*.db' -o -name '*.sqlite' \) -print 2>/dev/null |
  while read -r f; do head -c 16 "$f" | grep -q 'SQLite format 3' && printf '%s=%s;' "$f" "$f"; done)
install -d -m 700 /opt/bs-shop-sync && cp "$SH/sync/"*.js /opt/bs-shop-sync/
umask 077; printf 'SYNC_ROLE=online\nSYNC_PORT=4100\nSYNC_KEY=%s\nSYNC_FILES=%s\n' "$K" "$FILES" > "$E"
cat > /etc/systemd/system/bs-shop-mirror.service <<UNIT
[Unit]
Description=Bike Surgeon shop server mirror (panel files from the shop)
After=network.target
[Service]
EnvironmentFile=$E
ExecStart=$N --disable-warning=ExperimentalWarning /opt/bs-shop-sync/agent.js
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload && systemctl enable bs-shop-mirror >/dev/null 2>&1 && systemctl restart bs-shop-mirror
for i in $(seq 1 20); do sleep 0.5; curl -s -m 2 http://127.0.0.1:4100/healthz | grep -q online && exit 0; done
exit 1
