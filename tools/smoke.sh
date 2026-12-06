#!/bin/bash
# Opens the test APK on an Android emulator like a customer would and keeps what it sees in <out>:
# pictures (PNG), open times (open-*.txt, TotalTime in ms), what is inside the app screen (*.json) and the log.
#   bash tools/smoke.sh <apk> <out> <versionCode>
APK=$1; OUT=$2; VC=${3:-2}; P=com.bikepharma.app
mkdir -p "$OUT"
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }
look() {
  local pid; pid=$(adb shell pidof $P | tr -d '\r')
  adb forward --remove-all > /dev/null 2>&1
  if [ -n "$pid" ] && adb forward tcp:9222 "localabstract:webview_devtools_remote_$pid" > /dev/null; then
    timeout 60 node tools/smoke-cdp.mjs "$OUT" 9222 "$1" || echo "$1: could not look inside the app screen"
  else
    echo "$1: the app is not running"
  fi
}
opened() { adb shell am start -W -n $P/.MainActivity | tr -d '\r' > "$OUT/$1.txt"; grep -E "TotalTime|Status" "$OUT/$1.txt" | tr '\n' ' '; echo " <- $1"; }

adb install -r -g "$APK" || exit 1
adb logcat -c

# 1. first open after install: the app screens that came inside the app
opened open-1-first
shot 1a-first-open
sleep 3; shot 1b-after-3s
sleep 5; shot 1c-after-8s
look 1-first-open
adb shell dumpsys activity activities | tr -d '\r' | grep -iE "ResumedActivity|chrome" > "$OUT/1-activities.txt"

# 2. Back on the first screen: the app goes behind (Android home), it is not closed
adb shell input keyevent 4; sleep 2; shot 2-after-back
adb shell dumpsys activity activities | tr -d '\r' | grep -E "ResumedActivity" > "$OUT/2-after-back.txt"

# 3. open again (it was still running)
opened open-3-again
sleep 2; shot 3-open-again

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
opened open-4-old-copy
shot 4a-old-copy-open
sleep 3; shot 4b-after-3s
sleep 5; shot 4c-after-8s
look 4-self-update
adb shell "run-as $P cat files/app/app.json" > "$OUT/4-after.json"

# 5. open from cold again (now from the copy it fetched)
adb shell am force-stop $P
opened open-5-cold
sleep 2; shot 5-cold-open
look 5-cold-open

adb logcat -d | tr -d '\r' | grep -E "BPApp|chromium|AndroidRuntime|cr_|WebView" | tail -600 > "$OUT/logcat.txt"
{
  echo "Open times (ms, until the first app screen shows):"
  for f in open-1-first open-3-again open-4-old-copy open-5-cold; do echo "  $f: $(grep -oE 'TotalTime: [0-9]+' "$OUT/$f.txt" | grep -oE '[0-9]+')"; done
  echo "Chrome used: $(grep -ci chrome "$OUT/1-activities.txt")"
  echo "Copy before: $(cat "$OUT/4-before.json")"
  echo "Copy after : $(cat "$OUT/4-after.json")"
  echo "App crashes in log: $(grep -c 'FATAL EXCEPTION' "$OUT/logcat.txt")"
} > "$OUT/RESULT.txt"
cat "$OUT/RESULT.txt"
