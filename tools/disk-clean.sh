#!/usr/bin/env bash
# bikepharma.com: disk bhar gayi ho to (28t). Root se ek command (GitHub se seedha chalta hai, update.sh ki zaroorat nahi):
#   curl -fsSL https://raw.githubusercontent.com/samkhazi/bike-pharma-app/<commit>/tools/disk-clean.sh | bash
# 1) Sirf faltu cheezein hatata hai: staff-off.sh / block.sh ki 1 din se purani database copies, naye 2 ke alawa purane nightly
#    backups, adhure backups, bade logs (aakhri 5 MB rakhta hai), system logs/cache, pip/npm cache, trash, /tmp ki purani badi files.
#    Catalogues, photos, database (bikepharma.sqlite), .env, MySQL ko haath NAHI lagata.
# 2) Phir sirf dikhata hai baaki jagah kaun kha raha hai (kuch delete nahi): bade folders, badi files, zip/backup files, MySQL, CloudPanel backups.
# 3) Website local pe jawab na de to restart.sh.
# Test: BP_SITE=<folder> BP_TEST=1 (system-wide steps skip).
main() {
set -u
local SITE=${BP_SITE:-/home/bikepharma/htdocs/bikepharma.com} TEST=${BP_TEST:-}
[ "$(id -u)" = 0 ] || { echo "Root se chalao: pehle  sudo -i  phir ye command"; return 1; }
[ -d "$SITE" ] || { echo "Site folder nahi mila: $SITE"; return 1; }
local DATA="$SITE/data" d
d=$(sed -n 's/^DATA_DIR=//p' "$SITE/.env" 2>/dev/null | tail -1 | tr -d "\"' \r")
[ -n "$d" ] && case "$d" in /*) DATA=$d ;; *) DATA="$SITE/$d" ;; esac
local CAT="$DATA/project-files/catalogues" PH="$DATA/photos" SU FREED=0 B0 L=() f a b
SU=$(stat -c %U "$SITE")
hs() { numfmt --to=iec --suffix=B "${1:-0}" 2>/dev/null || echo "${1:-0}B"; }
usedb() { df -PB1 / | awk 'NR==2{print $3}'; }
sz() { [ $# -gt 0 ] || { echo 0; return; }; du -scb -- "$@" 2>/dev/null | tail -1 | cut -f1; }
line() { printf '  - %-42s %s\n' "$1" "$(hs "$2")"; }
del() {   # del "label" path... : size first, then rm -rf
  local l=$1 s; shift; [ $# -gt 0 ] || return 0
  s=$(sz "$@"); rm -rf -- "$@" 2>/dev/null
  [ "${s:-0}" -gt 0 ] && line "$l" "$s"; FREED=$((FREED + ${s:-0}))
}
trim() {  # trim "label" file maxMB : keep the last 5 MB of a big log (in RAM via /dev/shm, works on a full disk)
  local f=$2 s; [ -f "$f" ] || return 0; s=$(stat -c %s "$f")
  [ "$s" -gt $(( $3 * 1048576 )) ] || return 0
  tail -c 5242880 "$f" > /dev/shm/.bp-trim 2>/dev/null && cat /dev/shm/.bp-trim > "$f"; rm -f /dev/shm/.bp-trim
  line "$1" $(( s - 5242880 )); FREED=$((FREED + s - 5242880))
}
shrink() { # shrink "label" dir command... : run a cleaner, count what the dir lost
  local l=$1 dir=$2; shift 2; a=$(sz "$dir"); "$@" >/dev/null 2>&1 </dev/null; b=$(sz "$dir")
  [ $((a - b)) -gt 0 ] && line "$l" $((a - b)); FREED=$((FREED + a - b))
}
short() { sed -e "s#$DATA/#data/#g" -e "s#$DATA\$#data#" -e "s#$SITE/#site/#g"; }
big() {   # print "size date path" lines as a short table
  sort -rn | head -"$1" | while read -r s t p; do printf '  %7s  %s  %s\n' "$(hs "$s")" "$t" "$p"; done | short
}

echo "== disk-clean (28u)   site = $SITE   data = $DATA"
echo "== Disk pehle: $(df -h / | awk 'NR==2{print $3" bhari / "$2", khaali "$4" ("$5")"}')"
B0=$(usedb)
echo "== Faltu cheezein hata raha hu (catalogues, photos, database, .env, MySQL ko haath nahi)"
mapfile -t L < <(find "$DATA" "$SITE/data" -maxdepth 1 \( -name 'before-staff-off-*.sqlite' -o -name 'before-block-*.sqlite' \) -mtime +0 2>/dev/null | sort -u)
del "staff-off/block ki purani database copies" ${L[@]+"${L[@]}"}
mapfile -t L < <(ls -1 "$DATA"/backups/bikepharma-*.tar.gz 2>/dev/null | sort -r | tail -n +3)
del "purane nightly backups (naye 2 rakhe)" ${L[@]+"${L[@]}"}
mapfile -t L < <(find "$DATA/backups" -maxdepth 1 \( -name '.make-*' -o -name '*.part' \) -mmin +60 2>/dev/null)
del "adhure backups" ${L[@]+"${L[@]}"}
del "purani installer zips (site folder)" $(ls -d "$SITE"/bikepharma-*.zip 2>/dev/null)
for f in $(printf '%s\n' "$DATA/logs" "$SITE/data/logs" | sort -u); do
  trim "app log out.log (aakhri 5 MB rakhe)" "$f/out.log" 50
  trim "app log error.log (aakhri 5 MB rakhe)" "$f/error.log" 50
done
for f in /root/.pm2/pm2.log /home/"$SU"/.pm2/pm2.log /root/.pm2/logs/*.log /home/"$SU"/.pm2/logs/*.log; do trim "pm2 log $(basename "$f")" "$f" 50; done
del "pip / npm cache" /root/.cache/pip /home/"$SU"/.cache/pip /root/.npm/_cacache /home/"$SU"/.npm/_cacache
del "trash" /root/.local/share/Trash /home/"$SU"/.local/share/Trash
if [ -z "$TEST" ]; then
  command -v journalctl >/dev/null && shrink "system logs (journal, 200 MB rakhe)" /var/log/journal journalctl -q --vacuum-size=200M
  command -v apt-get >/dev/null && shrink "apt download cache" /var/cache/apt apt-get clean
  mapfile -t L < <(find /var/log -xdev -type f \( -name '*.gz' -o -name '*.[0-9]' -o -name '*.old' \) -mtime +7 2>/dev/null)
  del "purane system logs (/var/log, 7 din+)" ${L[@]+"${L[@]}"}
  mapfile -t L < <(find /tmp /var/tmp -xdev -type f -size +10M -mtime +2 2>/dev/null)
  del "/tmp ki purani badi files" ${L[@]+"${L[@]}"}
fi
echo "== Hataya: $(hs "$FREED")   |   Disk ab: $(df -h / | awk 'NR==2{print $3" bhari / "$2", khaali "$4" ("$5")"}')"

echo
echo "== Ab sirf dekh raha hu (kuch delete nahi). 1-3 minute lag sakta hai..."
echo "-- Sabse bade folders (/):"
du -xh --max-depth=1 / 2>/dev/null | sort -rh | sed -n '2,8p' | sed 's/^/  /'
echo "-- data folder:"
du -xh --max-depth=1 "$DATA" 2>/dev/null | sort -rh | sed -n '2,10p' | sed 's/^/  /' | short
echo "-- catalogues (rakhne hain, sirf size):"
du -xh --max-depth=1 "$CAT" 2>/dev/null | sort -rh | sed -n '2,9p' | sed 's/^/  /' | short
echo "-- brand sync (hero-sync) ke andar:"
du -xh --max-depth=2 "$CAT/hero-sync" 2>/dev/null | sort -rh | sed -n '2,9p' | sed 's/^/  /' | short
echo "-- Badi files 300 MB+ (catalogues/photos chhod ke):"
find / -xdev \( -path "$CAT" -o -path "$PH" -o -path "$DATA/backups/photos" \) -prune -o -type f -size +300M -printf '%s %TY-%Tm-%Td %p\n' 2>/dev/null | big 12
echo "-- zip/tar/rar/7z/sql/bak/old files 20 MB+ (catalogues chhod ke):"
find / -xdev \( -path "$CAT" -o -path "$PH" -o -path /usr -o -path /var/lib/dpkg \) -prune -o -type f \( -iname '*.zip' -o -iname '*.tar' -o -iname '*.tar.gz' -o -iname '*.tgz' -o -iname '*.rar' -o -iname '*.7z' -o -iname '*.sql' -o -iname '*.sql.gz' -o -iname '*.bak' -o -iname '*.old' -o -iname '*.sqlite.*' \) -size +20M -printf '%s %TY-%Tm-%Td %p\n' 2>/dev/null | big 12
echo "-- Aur:"
for f in /home/mysql /var/lib/mysql /home/clp/backups "$SITE/_to_delete" /root /home/"$SU" /tmp /var/log; do [ -e "$f" ] && line "$f" "$(sz "$f")"; done | short
a=$(sz /home/mysql/binlog.[0-9]* /var/lib/mysql/binlog.[0-9]*); [ "$a" -gt 0 ] && line "MySQL binlog files" "$a"
a=$(find "$DATA/backups/photos" -type f -links 1 -printf '%s\n' 2>/dev/null | awk '{s+=$1} END{print s+0}'); [ "$a" -gt 0 ] && line "backup me hi bachi photos (app se hati hui)" "$a"
a=$(find /proc/[0-9]*/fd -type l -lname '*(deleted)' 2>/dev/null | while read -r f; do stat -L -c %s "$f" 2>/dev/null; done | awk '{s+=$1} END{print s+0}')
[ "$a" -gt 104857600 ] && line "deleted files jo program abhi bhi pakde hain" "$a"

echo
local PORT; PORT=$(sed -n 's/^PORT=//p' "$SITE/.env" 2>/dev/null | tail -1 | tr -d "\"' \r"); PORT=${PORT:-3010}
if [ -z "$TEST" ]; then
  if [ "$(curl -s -o /dev/null -m 10 -w '%{http_code}' "http://127.0.0.1:$PORT/app.html")" = 200 ]; then echo "== Website chal rahi hai"
  else echo "== Website jawab nahi de rahi, restart kar raha hu"; su - "$SU" -c "cd '$SITE' && bash restart.sh" </dev/null; fi
fi
echo "== Is poore output ka screenshot Claude ko bhejo"
}
main "$@"
