#!/bin/bash
# Opens the test APK on an Android emulator like a customer would and keeps what it sees in <out>:
# pictures (PNG, named by milliseconds since the tap), when the app screen showed, what is inside the app screen
# (*.json) and the log.
#   bash tools/smoke.sh <apk> <out> <versionCode>
APK=$1; OUT=$2; VC=${3:-2}; P=com.bikepharma.app
mkdir -p "$OUT"
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }
# pictures one after another from the tap on for <seconds>: the phone's opening screen, the app's, the app screen
burst() {
  local t0 t
  t0=$(date +%s%3N)
  while :; do
    t=$(( $(date +%s%3N) - t0 ))
    [ "$t" -gt $(( $2 * 1000 )) ] && break
    adb exec-out screencap -p > "$OUT/$1-$(printf %05d "$t")ms.png"
  done
}
look() {
  local pid; pid=$(adb shell pidof $P | tr -d '\r')
  adb forward --remove-all > /dev/null 2>&1
  if [ -n "$pid" ] && adb forward tcp:9222 "localabstract:webview_devtools_remote_$pid" > /dev/null; then
    timeout 60 node tools/smoke-cdp.mjs "$OUT" 9222 "$1" || echo "$1: could not look inside the app screen"
  else
    echo "$1: the app is not running"
  fi
}
tap() { adb shell am start -n $P/.MainActivity > /dev/null; }
resumed() { adb shell dumpsys activity activities | tr -d '\r' | grep -E "ResumedActivity|chrome" > "$OUT/$1.txt"; }

adb install -r -g "$APK" || exit 1
# no "… isn't responding" boxes from the just-started emulator (its own home screen) over the app; Android closes such an
# app by itself instead (an "ANR in" line in the log)
adb shell settings put global hide_error_dialogs 1

# the emulator has just started: wait until it reaches the internet (else the first open shows "Can't reach the server")
for i in $(seq 1 60); do
  adb shell "ping -c 1 -W 2 bikepharma.com" 2>&1 | grep -q "PING bikepharma.com" && { echo "internet ok after ~$((i * 2))s"; break; }
  sleep 2
done
sleep 10
adb shell input keyevent 3; sleep 2
adb logcat -c
adb logcat -v threadtime > "$OUT/logcat-full.txt" 2>/dev/null &
LOGPID=$!

# 1. first open after install: the app screens that came inside the app
tap; burst 1-first-open 8
look 1-first-open
resumed 1-activities

# 2. Back on the first screen: the app goes behind (Android home), it is not closed
adb shell input keyevent 4; sleep 2; shot 2-after-back
resumed 2-after-back
if grep -q "ResumedActivity.*$P" "$OUT/2-after-back.txt"; then
  adb shell input keyevent 4; sleep 2; shot 2b-after-second-back
  resumed 2b-after-second-back
fi

# 3. open again (it was still running)
tap; sleep 2; shot 3-open-again

# 4. a phone with an OLDER copy of the app screens: the app must fetch the live one by itself and show it
adb shell am force-stop $P
OLD=$(mktemp)
# (marker before the page's own last </body>; earlier ones are inside the page's scripts)
node -e "const f=require('fs'),s=f.readFileSync(process.argv[1],'utf8'),i=s.lastIndexOf('</body>');f.writeFileSync(process.argv[2],s.slice(0,i)+'<script>window.__oldCopy=1</script>'+s.slice(i))" \
  android/app/src/main/assets/app/app.html "$OLD"
adb push "$OLD" /data/local/tmp/old.html > /dev/null
adb shell "run-as $P mkdir -p files/app"
adb shell "cat /data/local/tmp/old.html | run-as $P sh -c 'cat > files/app/app.html'"
adb shell "echo '{\"apk\":$VC,\"etag\":\"W/\\\"old\\\"\"}' | run-as $P sh -c 'cat > files/app/app.json'"
adb shell "run-as $P cat files/app/app.json" > "$OUT/4-before.json"
tap; burst 4-old-copy 9
look 4-self-update
adb shell "run-as $P cat files/app/app.json" > "$OUT/4-after.json"
resumed 4-activities

# 5. open from cold again (now from the copy it fetched)
adb shell am force-stop $P
sleep 1
tap; burst 5-cold-open 6
look 5-cold-open

kill $LOGPID 2>/dev/null
grep -E "BPApp|Displayed com.bikepharma|Fully drawn com.bikepharma|AndroidRuntime|FATAL|ANR in|cr_AwContents|chromium.*(CONSOLE|Uncaught)" "$OUT/logcat-full.txt" | tail -800 > "$OUT/logcat.txt"
rm -f "$OUT/logcat-full.txt"
{
  echo "When the app screen showed (one line per open from cold: 1 first, 4 old copy, 5 cold):"
  grep "app screen shown" "$OUT/logcat.txt" | sed 's/^.*BPApp *: /  /'
  echo "Each step (the app screens' own clock, and the first screen's data the app asked the server for):"
  grep -E "app screens ready|first screen's data" "$OUT/logcat.txt" | sed 's/^.*BPApp *: /  /'
  echo "Android's own times (Displayed = first picture, the app's opening screen; Fully drawn = app screen shown):"
  grep -oE "(Displayed|Fully drawn) com.bikepharma.app/.MainActivity.*" "$OUT/logcat.txt" | sed 's/^/  /'
  echo "App screens made: $(grep -c 'BPApp *: app start' "$OUT/logcat.txt") (3 expected: open 1, 4 and 5)"
  echo "Chrome used: $(cat "$OUT/1-activities.txt" "$OUT/4-activities.txt" | grep -ci chrome)"
  echo "Back on the first screen: $(grep -q "ResumedActivity.*$P" "$OUT/2-after-back.txt" && echo 'app still open' || echo 'app went behind')"
  echo "Copy before: $(cat "$OUT/4-before.json")"
  echo "Copy after : $(cat "$OUT/4-after.json")"
  echo "App crashes in log: $(grep -c 'FATAL EXCEPTION' "$OUT/logcat.txt")"
  echo "Not responding (ANR) in log: $(grep 'ANR in' "$OUT/logcat.txt" | sed 's/^.*ANR in /  /' | tr '\n' ' ')"
} > "$OUT/RESULT.txt"
cat "$OUT/RESULT.txt"
