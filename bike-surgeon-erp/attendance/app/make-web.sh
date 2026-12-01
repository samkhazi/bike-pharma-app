#!/bin/bash
# Puts the shop screen inside the app (app/src/main/assets/web, not in git), run before the Gradle build:
#   - the attendance's own page and code (../web), the same files the server has
#   - web-app/app-mode.js: the app's key (no login), runs first
#   - face-api, the version the page names, from npm (npm checks it against the registry's checksum)
#   - the face models: the same files as on the server, checked by their SHA-256 (they are not in this repository)
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); WEB=$HERE/../web; OUT=$HERE/app/src/main/assets/web
FACEAPI=1.7.12
CDN="https://cdn.jsdelivr.net/npm/@vladmandic/face-api@$FACEAPI/dist/face-api.min.js"
rm -rf "$OUT"; mkdir -p "$OUT/models"
for f in index.html app.css common.js kiosk.js logo.svg icon.svg icon-192.png icon-512.png manifest.json; do cp "$WEB/$f" "$OUT/$f"; done
cp "$HERE/web-app/app-mode.js" "$OUT/app-mode.js"

# the page: face-api from the app, the app's script before the others
grep -qF "$CDN" "$OUT/index.html" || { echo "index.html does not name face-api $FACEAPI any more: change FACEAPI in make-web.sh"; exit 1; }
python3 - "$OUT/index.html" "$CDN" <<'PY'
import sys
p, cdn = sys.argv[1], sys.argv[2]
s = open(p, encoding='utf-8').read()
s = s.replace(cdn, 'face-api.min.js')
i = s.find('<script')
assert i > 0, 'no script in index.html'
s = s[:i] + '<script src="app-mode.js"></script>\n' + s[i:]
open(p, 'w', encoding='utf-8').write(s)
PY

# the npm package has the browser bundle as dist/face-api.js (the CDN makes the .min.js of it); either is the same tool
T=$(mktemp -d)
(cd "$T" && npm pack --silent "@vladmandic/face-api@$FACEAPI" >/dev/null && tar -xzf "vladmandic-face-api-$FACEAPI.tgz")
ls "$T/package/dist/"
for F in face-api.min.js face-api.js; do [ -f "$T/package/dist/$F" ] && { cp "$T/package/dist/$F" "$OUT/face-api.min.js"; break; }; done
rm -rf "$T"
[ -s "$OUT/face-api.min.js" ] || { echo "face-api $FACEAPI: no browser bundle in the npm package"; exit 1; }
grep -q 'TinyFaceDetectorOptions' "$OUT/face-api.min.js" || { echo "face-api $FACEAPI: the bundle has no face detector"; exit 1; }
echo "face-api $FACEAPI: $(wc -c < "$OUT/face-api.min.js") bytes"

# the face check's fast way (WebAssembly, common.js): the two files of the tfjs version this face-api carries, from npm
# (npm checks the package against the registry's checksum); one thread only, so not the threaded file
TFJS=4.7.0
grep -qF "\"$TFJS\"" "$OUT/face-api.min.js" || { echo "face-api $FACEAPI does not carry tfjs $TFJS: change TFJS in make-web.sh"; exit 1; }
grep -q 'setWasmPaths' "$OUT/face-api.min.js" || { echo "face-api $FACEAPI: the bundle has no WebAssembly way"; exit 1; }
T=$(mktemp -d)
(cd "$T" && npm pack --silent "@tensorflow/tfjs-backend-wasm@$TFJS" >/dev/null && tar -xzf "tensorflow-tfjs-backend-wasm-$TFJS.tgz")
mkdir -p "$OUT/wasm"
for W in tfjs-backend-wasm.wasm tfjs-backend-wasm-simd.wasm; do
  [ -s "$T/package/dist/$W" ] || { echo "tfjs-backend-wasm $TFJS: no dist/$W in the npm package"; exit 1; }
  cp "$T/package/dist/$W" "$OUT/wasm/$W"
  echo "wasm $W: $(wc -c < "$OUT/wasm/$W") bytes, sha256 $(sha256sum "$OUT/wasm/$W" | cut -d' ' -f1)"
done
rm -rf "$T"

while read -r SUM NAME; do
  for SRC in "https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights/$NAME" \
             "https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@master/weights/$NAME" \
             "https://panel.bikesurgeon.online/attendance/models/$NAME" \
             "https://billing.bikesurgeon.online/attendance/models/$NAME"; do
    if curl -fsSL -m 120 -o "$OUT/models/$NAME" "$SRC" 2>/dev/null && [ "$(sha256sum "$OUT/models/$NAME" | cut -d' ' -f1)" = "$SUM" ]; then
      echo "model $NAME: OK ($SRC)"; continue 2
    fi
  done
  echo "model $NAME: no source gave the right file"; exit 1
done <<'SUMS'
14c60659a31b6b7b1320077171b8f8adcb24ef0e62dde62ce603bcb49a1b49b5 tiny_face_detector_model-weights_manifest.json
b7503ce7df31039b1c43316a9b865cab6a70dd748cc602d3fa28b551503c3871 tiny_face_detector_model-shard1
d30f6cc341009ea4f8223876959289b96576fc54a2615f92da9741ab9c5f0bbc face_landmark_68_model-weights_manifest.json
4611ef65c87d836d03d684b30eec4d195d8b219fa1dd58fc58945831c6b9299b face_landmark_68_model-shard1
6619f4126f845c1f7857f39cbd79565f375734f46e0dd25d9602f8dc21cda9f5 face_recognition_model-weights_manifest.json
412566a2b8d814d84c60b8055ec5d3b3b2328ef7cd7853384e03ec3db7b053d8 face_recognition_model-shard1
69350fdecd845c532e44dd8f7d0521c773505ef46b87cc34f46640a0cc334ecc face_recognition_model-shard2
SUMS
echo "The shop screen is inside the app: $OUT"
