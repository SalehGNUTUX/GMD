#!/bin/bash
# Boots the Vite dev server + Electron, runs test/smoke.js against them, cleans up.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FIX="$ROOT/test/fixtures"
cd "$ROOT"

command -v ffmpeg >/dev/null || { echo "ffmpeg is required to run the tests"; exit 1; }

# A fixture whose name carries a space and shell metacharacters. With argv these
# are just characters; with the old `bash -c` command strings they were code.
mkdir -p "$FIX"
if [ ! -f "$FIX/in put\$(echo hi).mp4" ]; then
  ffmpeg -v error -f lavfi -i testsrc=duration=3:size=320x240:rate=15 \
         -f lavfi -i sine=frequency=440:duration=3 \
         -c:v libx264 -c:a aac -shortest -y "$FIX/in put\$(echo hi).mp4" || exit 1
fi

cleanup() {
  [ -n "${TEST_DATA:-}" ] && rm -rf "$TEST_DATA"
  # ‏npx يُطلِقُ Electron وVite عمليّتَين تحتَه، وقتلُه وحدَه كانَ يتركُهما يعملانِ
  # فيمسكُ Electron المنفذَ 9222 ويُسقِطُ الجولةَ التالية. فكلٌّ يُطلَقُ رأسَ مجموعةٍ
  # بـsetsid ويُقتَلُ بمجموعتِه.
  [ -n "${EPID:-}" ] && { kill -TERM -- "-$EPID" 2>/dev/null; sleep 1; kill -KILL -- "-$EPID" 2>/dev/null; }
  [ -n "${VPID:-}" ] && { kill -TERM -- "-$VPID" 2>/dev/null; sleep 1; kill -KILL -- "-$VPID" 2>/dev/null; }
}
trap cleanup EXIT
# ‏timeout يُرسِلُ TERM، وEXIT وحدَه لا يُنفَّذُ عندَها فيبقى Electron يعمل
trap 'exit 130' INT TERM

# A stale Electron holding the debug port would silently make the harness attach
# to yesterday's build and report failures the current source does not have.
if ss -ltn 2>/dev/null | grep -q ':9222 '; then
  echo "port 9222 is already in use — close the other Electron instance first"
  exit 1
fi

setsid npx vite > /tmp/gmd-test-vite.log 2>&1 &
VPID=$!
# حتّى دقيقتَين: على قرصٍ بطيءٍ أو بعدَ تغيُّرِ الاعتماديّاتِ يتأخّرُ Vite في جولتِه الأولى
# قرابةَ دقيقة، وكانَ Electron يُطلَقُ قبلَه فيحمّلُ صفحةً فارغةً تُسقِطُ الفحوصَ كلَّها
VITE_UP=0
for _ in $(seq 1 240); do
  curl -sf -o /dev/null http://localhost:5173/ && { VITE_UP=1; break; }
  sleep 0.5
done
[ "$VITE_UP" = 1 ] || { echo "Vite did not start — see /tmp/gmd-test-vite.log"; exit 1; }

# بياناتٌ معزولةٌ في مجلَّدٍ مؤقّت: الفحوصُ تكتبُ سجلَّ الملفّاتِ وجذورَ المعرض،
# ولا يجوزُ أن تمسَّ ما في ~/.config لمن يطوّرُ على جهازِه
TEST_DATA=$(mktemp -d /tmp/gmd-test-data.XXXXXX)
export GMD_TEST_DOWNLOADS="${GMD_TEST_DOWNLOADS:-$TEST_DATA/Downloads}" GMD_BRIDGE_PORT="${GMD_BRIDGE_PORT:-47899}"
mkdir -p "$GMD_TEST_DOWNLOADS"
GMD_USER_DATA="$TEST_DATA" GMD_TEST_ALLOW_SH=1 setsid npx electron . --remote-debugging-port=9222 > /tmp/gmd-test-electron.log 2>&1 &
EPID=$!
sleep 8

# ‏WebSocket عامٌّ منذ Node 22، وقبلَه خلفَ علَم. والعلَمُ يُمرَّرُ للفحصِ وحدَه لا
# عبرَ NODE_OPTIONS: Electron يرثُها فيرفضُ العلَمَ ولا يُقلِع.
WS_FLAG=""
node -e 'process.exit(typeof WebSocket === "undefined" ? 1 : 0)' || WS_FLAG="--experimental-websocket"
SRC="$ROOT" FFDIR="$FIX" node $WS_FLAG "${GMD_SCRIPT:-$ROOT/test/smoke.js}"
