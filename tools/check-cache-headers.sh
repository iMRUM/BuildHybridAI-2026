#!/usr/bin/env bash
# Checks Firebase Hosting Cache-Control headers (P29).
# Usage: tools/check-cache-headers.sh <base-url>   e.g. http://127.0.0.1:5000 or https://hearthguard-2026.web.app
set -u
base="${1:?usage: $0 <base-url>}"
base="${base%/}"
fail=0

cc() { curl -sI "$base$1" | tr -d '\r' | awk -F': ' 'tolower($1)=="cache-control"{print $2}' | tail -1; }

expect() {
  local path="$1" want="$2" got
  got="$(cc "$path")"
  if [ "$got" = "$want" ]; then
    echo "PASS $path -> $got"
  else
    echo "FAIL $path -> '$got' (want '$want')"
    fail=1
  fi
}

asset="$(curl -s "$base/" | grep -o '/assets/[^"]*\.js' | head -1)"
if [ -z "$asset" ]; then
  echo "FAIL could not find an /assets/*.js script in $base/"
  exit 1
fi

expect / "no-cache"
expect /node "no-cache"
expect /firebase-messaging-sw.js "no-cache"
expect /manifest.webmanifest "no-cache"
expect "$asset" "public, max-age=31536000, immutable"
expect /icons/icon-192.png "max-age=3600"

# Deep links (one and several segments) must still reach the SPA.
for p in /node /alerts /debug/router /join/h1/i1; do
  ct="$(curl -s -o /dev/null -w '%{http_code} %{content_type}' "$base$p")"
  case "$ct" in
    "200 text/html"*) echo "PASS $p -> $ct" ;;
    *) echo "FAIL $p -> $ct (want 200 text/html)"; fail=1 ;;
  esac
done

# A missing hashed asset must be a real 404, not the SPA index.html cached as immutable.
status="$(curl -s -o /dev/null -w '%{http_code}' "$base/assets/p29-missing-asset.js")"
if [ "$status" = "404" ]; then
  echo "PASS /assets/p29-missing-asset.js -> $status"
else
  echo "FAIL /assets/p29-missing-asset.js -> $status (want 404)"
  fail=1
fi

exit $fail
