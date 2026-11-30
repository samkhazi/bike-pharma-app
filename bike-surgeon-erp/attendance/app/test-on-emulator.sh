#!/bin/bash
# The Android app on GitHub's emulator (.github/workflows/attendance-app.yml), with NO internet: it must open in its own
# window, show its own page and get face-api, the face models and the face check ready from inside the app.
# The emulator never reaches the server, so the screenshot printed in the (public) log can show no staff data; it is
# printed only when the emulator really has no internet and the staff list was not shown.
set -uo pipefail
APK=$1; PKG=com.bikesurgeon.attendance; T=${RUNNER_TEMP:-/tmp}; L=$T/app-log.txt
adb wait-for-device
adb shell svc wifi disable >/dev/null 2>&1 || true
adb shell svc data disable >/dev/null 2>&1 || true
sleep 2
NET=$(adb shell ping -c 1 -W 2 panel.bikesurgeon.online 2>&1 | tr -d '\r' | head -2)
echo "Emulator internet check: $NET"
case "$NET" in *"unknown host"*) OFF=1 ;; *) OFF=0 ;; esac
adb install -r -g "$APK" || exit 1          # -g: camera and location allowed, so no Android question covers the screen
adb logcat -c
adb shell am start -W -n "$PKG/.LauncherActivity" || exit 1
for i in $(seq 1 80); do
  adb logcat -d -v brief -s BSAtt:V AndroidRuntime:E > "$L" 2>/dev/null
  grep -q 'BSATT models:' "$L" && break
  sleep 2
done
sleep 2; adb logcat -d -v brief -s BSAtt:V AndroidRuntime:E > "$L" 2>/dev/null
cat "$L"
F=0
grep -q 'FATAL EXCEPTION' "$L" && { echo "FAILED: the app crashed"; F=1; }
grep -q 'page https://panel.bikesurgeon.online/attendance/' "$L" || { echo "FAILED: the app's page did not open"; F=1; }
grep -q 'BSATT app-mode ready: face-api in the app, key set' "$L" || { echo "FAILED: face-api or the app's key is missing"; F=1; }
grep -q 'BSATT models: all loaded' "$L" || { echo "FAILED: the face models or the face check did not get ready inside the app"; F=1; }
grep -q 'face check ready (' "$L" || { echo "FAILED: the face check did not say it is ready"; F=1; }
grep -q 'face check: the graphics did not answer' "$L" && echo "NOTE: the emulator's graphics did not answer in time: the face check moved to the processor (the fallback worked)"
adb shell dumpsys activity activities 2>/dev/null | grep -m2 -E 'mResumedActivity|topResumedActivity'
if grep -q 'BSATT staff list shown' "$L"; then echo "The emulator reached the server: no screenshot in the log"; OFF=0; fi
if [ "$OFF" = 1 ]; then
  adb exec-out screencap -p > "$T/shot.png" && { echo "SCREENSHOT-PNG-BASE64-BEGIN"; base64 -w 76 "$T/shot.png"; echo "SCREENSHOT-PNG-BASE64-END"; }
fi
[ "$F" = 0 ] && echo "The app opened in its own window, with its page, face-api and the face models inside: OK"
exit $F
