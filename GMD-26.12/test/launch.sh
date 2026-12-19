#!/bin/bash
# يُشغِّلُ الحزمةَ المفكوكةَ ويتحقّقُ أنّ فتحَ GMD لا يفتحُ متصفّحاً، ولو كانَ متصفّحٌ بلا الإضافةِ يعمل.
# الاستعمال: bash test/launch.sh dist-electron/linux-unpacked/gmd-gui
set -uo pipefail
APP="$(readlink -f "$1")"; T=$(mktemp -d); BIN="$T/bin"; CALLS="$T/calls"; PORT=9333; fail=0
mkdir -p "$BIN" "$T/home/.config/mozilla/firefox/x.default" "$T/run"; chmod 700 "$T/run"; : > "$CALLS"
for b in firefox firefox-esr brave brave-browser google-chrome chromium chromium-browser opera vivaldi microsoft-edge \
         xdg-open kde-open kde-open5 kde-open6 kioclient gio gvfs-open sensible-browser x-www-browser xdg-settings xdg-mime; do
  printf '#!/bin/sh\necho "%s $*" >> "%s"\n' "$b" "$CALLS" > "$BIN/$b"; chmod +x "$BIN/$b"
done
mkdir "$T/real"; cp "$(readlink -f "$(command -v node)")" "$T/real/firefox"
"$T/real/firefox" -e "setTimeout(() => {}, 600000)" & FOX=$!
APPS="$T/home/.local/share/applications"; MIME="$T/home/.config/mimeapps.list"; mkdir -p "$APPS"
printf '[Desktop Entry]\nType=Application\nName=GMD\nExec=/bin/true %%U\nMimeType=x-scheme-handler/gmd;\n' > "$APPS/gmd-gui.desktop"
APID=
stop() { [ -n "$APID" ] && { kill -TERM -- "-$APID" 2>/dev/null; sleep 2; kill -KILL -- "-$APID" 2>/dev/null; }; APID=; }
trap 'stop; kill $FOX 2>/dev/null; rm -rf "$T"' EXIT
check() { if [ "$2" = 1 ]; then echo "PASS  $1"; else echo "FAIL  $1"; fail=1; fi; }
launch() {
  env -u DBUS_SESSION_BUS_ADDRESS HOME="$T/home" XDG_CONFIG_HOME="$T/home/.config" XDG_RUNTIME_DIR="$T/run" XDG_CURRENT_DESKTOP=KDE \
    KDE_SESSION_VERSION=6 PATH="$BIN:$PATH" setsid "$APP" --remote-debugging-port=$PORT "$@" > "$T/app.log" 2>&1 &
  APID=$!
}
waitfor() { for _ in $(seq 1 60); do curl -s "http://127.0.0.1:$PORT/json" | grep -q "$1" && { echo 1; return; }; sleep 1; done; echo 0; }

launch
check "the window opens" "$(waitfor 'app://localhost/index.html')"
check "a running browser without the add-on gets the GMD setup window" "$(waitfor 'setup=firefox')"
sleep 5
check "opening GMD opens no browser" "$(grep -qvE '^xdg-(settings|mime)' "$CALLS" && echo 0 || echo 1)"
check "the gmd:// scheme is registered the first time" "$(grep -q '^x-scheme-handler/gmd=gmd-gui.desktop' "$MIME" || grep -q '^xdg-settings set' "$CALLS" && echo 1 || echo 0)"
cat "$CALLS" "$MIME"; stop; : > "$CALLS"
printf '[Default Applications]\nx-scheme-handler/gmd=gmd-gui.desktop\n' > "$MIME"; touch -d 2020-01-01 "$MIME"
launch
check "the window opens again" "$(waitfor 'app://localhost/index.html')"
sleep 12
check "and nothing at all is called the second time" "$([ -s "$CALLS" ] && echo 0 || echo 1)"
check "and the system application list is not rewritten" "$([ "$(stat -c %Y "$MIME")" = "$(date -d 2020-01-01 +%s)" ] && echo 1 || echo 0)"
cat "$CALLS"; [ $fail = 0 ] || tail -30 "$T/app.log"
exit $fail
