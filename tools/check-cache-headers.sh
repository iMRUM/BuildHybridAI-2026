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

exit $fail
