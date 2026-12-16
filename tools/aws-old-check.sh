#!/bin/bash
# 28v  AWS move, step 3: read-only facts from the OLD bikepharma.com server (Hostinger).
# Changes nothing. Only saves the list of installed packages to /root/old-packages.txt,
# so the new AWS server can compare against it later. No passwords or .env values are printed.
# Run as root on the OLD server:
#   curl -fsSL https://raw.githubusercontent.com/samkhazi/bike-pharma-app/<commit>/tools/aws-old-check.sh | bash
# Everything sits inside main() so bash reads the whole script before running it.
main() {
  if [ "$(id -u)" != 0 ]; then echo "!! Isse root se chalao"; return 1; fi
  local S=${BP_SITE:-/home/bikepharma/htdocs/bikepharma.com}
  local E="$S/.env" U f nodev line
  U=$(stat -c %U "$S" 2>/dev/null || echo bikepharma)
  [ -r /etc/os-release ] && . /etc/os-release
  echo "== aws-old-check (28v): sirf padhta hai, kuch nahi badalta"
  echo "== System: ${PRETTY_NAME:-?} $(uname -m), $(nproc) CPU, time zone $(timedatectl show -p Timezone --value 2>/dev/null || cat /etc/timezone 2>/dev/null)"
  echo "== Memory: $(free -h | awk '/^Mem:/{print $2" total, "$7" free"}'), swap $(free -h | awk '/^Swap:/{print $2}')"
  echo "== Disk: $(df -h / | awk 'NR==2{print $3" used of "$2", "$4" free ("$5")"}')"
  nodev=$(su - "$U" -c 'command -v node >/dev/null 2>&1 && node -v' 2>/dev/null)
  echo "== Node: ${nodev:-not on PATH} | .nvm: $(ls "/home/$U/.nvm/versions/node" 2>/dev/null | tr '\n' ' ')| /usr/bin/node: $(/usr/bin/node -v 2>/dev/null)"
  echo "== Database: $(mysql --version 2>/dev/null | sed 's/ for .*//')"
  echo "== Python: $(python3 --version 2>/dev/null) | Chrome: $(for b in google-chrome chromium chromium-browser; do command -v "$b" >/dev/null 2>&1 && "$b" --version 2>/dev/null; done | head -1)"
  echo "== Web sites (nginx): $(ls /etc/nginx/sites-enabled 2>/dev/null | tr '\n' ' ')"
  echo "== Users in /home: $(ls /home 2>/dev/null | tr '\n' ' ')"
  echo "== Programs listening (port program):"
  ss -ltnpH 2>/dev/null | awk '{print $4, $6}' | sed -E 's/users:\(\("([^"]+)".*/\1/' | sort -u | tr '\n' ';'; echo
  echo "== Site settings: $(grep -E '^(PORT|DATA_DIR|MYSQL_HOST|MYSQL_PORT|MYSQL_DATABASE)=' "$E" 2>/dev/null | tr '\n' ' ')"
  echo "== .env names (no values): $(grep -oE '^[A-Za-z_][A-Za-z0-9_]*=' "$E" 2>/dev/null | tr -d '=' | tr '\n' ' ')"
  echo "== Backup copy goes to: $(grep -E '^BACKUP_COPY_TO=' "$E" 2>/dev/null | cut -d= -f2- | cut -d: -f1)"
  echo "== SSL: $(ls /etc/nginx/ssl-certificates 2>/dev/null | grep -i bikepharma | tr '\n' ' ')| ends $(openssl x509 -noout -enddate -in /etc/nginx/ssl-certificates/bikepharma.com.crt 2>/dev/null | cut -d= -f2)"
  echo "== SSH: $(sshd -T 2>/dev/null | grep -iE '^(port|permitrootlogin|passwordauthentication|allowtcpforwarding) ' | tr '\n' ' ')"
  echo "== Firewall (ufw): $(ufw status 2>/dev/null | head -1)"
  ufw status 2>/dev/null | grep -E '(^| )(22|8443)(/| )' | head -8
  echo "== /etc/cron.d: $(ls /etc/cron.d 2>/dev/null | tr '\n' ' ')"
  for f in /etc/cron.d/bikepharma /etc/cron.d/bp-*; do
    [ -f "$f" ] || continue
    echo "-- $f"; grep -vE '^[[:space:]]*(#|$)' "$f"
  done
  echo "-- root crontab:"; crontab -l 2>/dev/null | grep -vE '^[[:space:]]*(#|$)'
  echo "-- $U crontab:"; crontab -u "$U" -l 2>/dev/null | grep -vE '^[[:space:]]*(#|$)'
  if apt-mark showmanual > /root/old-packages.txt 2>/dev/null; then
    echo "== Package list saved: $(wc -l < /root/old-packages.txt) packages in /root/old-packages.txt"
  fi
  echo "== Done. Kuch nahi badla. Is poore output ka screenshot Claude ko bhejo."
}
main "$@"
