#!/usr/bin/env bash
# Checks a deployed stream relay (P86) from outside: refusals only, so it needs no token and no camera.
#   tools/stream-relay/selftest.sh https://<ip-with-dashes>.sslip.io
set -uo pipefail
URL=${1:?usage: selftest.sh <relay url>}
URL=${URL%/}
WEB=https://hearthguard-2026.web.app
FAIL=0
check() { if [ "$2" = 1 ]; then echo "ok   $1"; else echo "FAIL $1"; FAIL=$((FAIL + 1)); fi; }

ws() {  # ws <origin> <query>: prints status line and body (the error frame) for a WebSocket upgrade
  curl -sS -i -N --http1.1 --max-time 6 \
    -H "Origin: $1" -H "Connection: Upgrade" -H "Upgrade: websocket" \
    -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
    "$URL/api/ws?$2" 2>/dev/null | tr -d '\0'
}

out=$(ws "$WEB" "src=rtsp%3A%2F%2Fexample.com%2Fx")
check "no token -> 101 + hg:unauthenticated" "$( [[ "$out" == *"101"* && "$out" == *"hg:unauthenticated"* ]] && echo 1)"

out=$(ws "$WEB" "src=rtsp%3A%2F%2Fexample.com%2Fx&token=not-a-token")
check "bad token -> hg:unauthenticated" "$( [[ "$out" == *"hg:unauthenticated"* ]] && echo 1)"

out=$(ws "https://evil.example" "src=rtsp%3A%2F%2Fexample.com%2Fx")
check "foreign origin -> 403" "$( [[ "$out" == "HTTP/1.1 403"* ]] && echo 1)"

code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 6 -H "Origin: $WEB" "$URL/api/streams")
check "stream list -> 404" "$( [ "$code" = 404 ] && echo 1)"

code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 6 -H "Origin: $WEB" "$URL/api/frame.jpeg?src=exec:true")
check "frame/exec -> 404" "$( [ "$code" = 404 ] && echo 1)"

if [ "$FAIL" = 0 ]; then echo PASS; exit 0; fi
echo "FAIL ($FAIL)"
exit 1
