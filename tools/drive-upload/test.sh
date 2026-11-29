#!/usr/bin/env bash
# Offline test for upload.sh: a fake rclone records its arguments.
set -u
here="$(cd "$(dirname "$0")" && pwd)"; tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT; fail=0
printf '#!/usr/bin/env bash\n[ "$1" = listremotes ] && { echo "${FAKE_REMOTES:-hearthguard-drive:}"; exit 0; }\nprintf "%%s\\n" "$@" > "%s/args"\n' "$tmp" > "$tmp/rclone"; chmod +x "$tmp/rclone"
RCLONE="$tmp/rclone" bash "$here/upload.sh" --dry-run >/dev/null 2>&1
main="$(cd "$here" && cd "$(git rev-parse --git-common-dir)/.." && pwd)"
args="$(cat "$tmp/args" 2>/dev/null)"
grep -qx copy <<<"$args" && echo "ok   uses rclone copy (never sync)" || { echo "FAIL copy"; fail=1; }
grep -qx "$main/assets/generated" <<<"$args" && echo "ok   source is the main checkout's assets/generated" || { echo "FAIL source: $args"; fail=1; }
grep -qx "hearthguard-drive:Hearthguard generated assets" <<<"$args" && echo "ok   destination folder" || { echo "FAIL dest"; fail=1; }
grep -qx -- "--dry-run" <<<"$args" && echo "ok   passes --dry-run through" || { echo "FAIL dry-run"; fail=1; }
FAKE_REMOTES="other:" RCLONE="$tmp/rclone" bash "$here/upload.sh" >/dev/null 2>&1; [ $? -eq 2 ] && echo "ok   missing remote exits 2" || { echo "FAIL missing remote"; fail=1; }
# On the Pi (DRIVE_PULL=1) it pulls master first; a failed pull still uploads what is there.
printf '#!/usr/bin/env bash\nprintf "%%s\\n" "$*" >> "%s/gitcalls"\n[ "${FAKE_PULL_FAIL:-}" = 1 ] && [[ "$*" == *pull* ]] && exit 1\nexec git "$@"\n' "$tmp" > "$tmp/git"; chmod +x "$tmp/git"
rm -f "$tmp/args"; DRIVE_PULL=1 GIT="$tmp/git" RCLONE="$tmp/rclone" bash "$here/upload.sh" >/dev/null 2>&1
grep -q -- "pull --ff-only" "$tmp/gitcalls" 2>/dev/null && echo "ok   DRIVE_PULL=1 pulls before uploading" || { echo "FAIL pull"; fail=1; }
rm -f "$tmp/args"; out="$(FAKE_PULL_FAIL=1 DRIVE_PULL=1 GIT="$tmp/git" RCLONE="$tmp/rclone" bash "$here/upload.sh" 2>&1)"
[ -s "$tmp/args" ] && grep -q "pull failed" <<<"$out" && echo "ok   a failed pull warns and still uploads" || { echo "FAIL pull failure: $out"; fail=1; }
rm -f "$tmp/gitcalls"; RCLONE="$tmp/rclone" GIT="$tmp/git" bash "$here/upload.sh" >/dev/null 2>&1
[ ! -s "$tmp/gitcalls" ] || ! grep -q pull "$tmp/gitcalls" && echo "ok   no pull without DRIVE_PULL" || { echo "FAIL pulled without DRIVE_PULL"; fail=1; }
# DRIVE_RAW=1 (the Pi): also copies every ~/hearthguard-*/tools/*/.out to <folder>/raw/<dir>/<tool>.
fakehome="$tmp/home"; mkdir -p "$fakehome/hearthguard-gen/tools/clipgen/.out" "$fakehome/hearthguard-media/tools/mediagen/.out" "$fakehome/other/tools/x/.out" "$fakehome/hearthguard-live/clips" "$fakehome/hearthguard-live/raw"
printf '#!/usr/bin/env bash\n[ "$1" = listremotes ] && { echo hearthguard-drive:; exit 0; }\necho "$2 -> $3" >> "%s/copies"\n[ "${FAKE_FAIL_RAW:-}" = 1 ] && [[ "$2" == *clipgen* ]] && exit 1\nexit 0\n' "$tmp" > "$tmp/rclone2"; chmod +x "$tmp/rclone2"
rm -f "$tmp/copies"; HOME="$fakehome" DRIVE_RAW=1 RCLONE="$tmp/rclone2" bash "$here/upload.sh" >/dev/null 2>&1; rc=$?
c="$(cat "$tmp/copies" 2>/dev/null)"
grep -q "assets/generated -> hearthguard-drive:Hearthguard generated assets$" <<<"$c" && echo "ok   raw mode still uploads assets/generated" || { echo "FAIL assets: $c"; fail=1; }
grep -q "hearthguard-gen/tools/clipgen/.out -> hearthguard-drive:Hearthguard generated assets/raw/hearthguard-gen/clipgen$" <<<"$c" && echo "ok   clipgen raw outputs uploaded" || { echo "FAIL clipgen: $c"; fail=1; }
grep -q "hearthguard-media/tools/mediagen/.out -> hearthguard-drive:Hearthguard generated assets/raw/hearthguard-media/mediagen$" <<<"$c" && echo "ok   mediagen raw outputs uploaded" || { echo "FAIL mediagen: $c"; fail=1; }
grep -q "hearthguard-live/clips -> hearthguard-drive:Hearthguard generated assets/raw/hearthguard-live/clips$" <<<"$c" && echo "ok   live clips uploaded" || { echo "FAIL live clips: $c"; fail=1; }
! grep -q "hearthguard-live/raw" <<<"$c" && echo "ok   live raw segments stay on the Pi" || { echo "FAIL live raw: $c"; fail=1; }
! grep -q "other/" <<<"$c" && echo "ok   only ~/hearthguard-* folders" || { echo "FAIL other: $c"; fail=1; }
[ $rc -eq 0 ] && echo "ok   exit 0 when all copies pass" || { echo "FAIL rc $rc"; fail=1; }
rm -f "$tmp/copies"; HOME="$fakehome" FAKE_FAIL_RAW=1 DRIVE_RAW=1 RCLONE="$tmp/rclone2" bash "$here/upload.sh" >/dev/null 2>&1; rc=$?
[ $rc -ne 0 ] && grep -q mediagen "$tmp/copies" && echo "ok   one failed copy: others still run, exit nonzero" || { echo "FAIL partial failure rc=$rc"; fail=1; }
rm -f "$tmp/copies"; HOME="$fakehome" RCLONE="$tmp/rclone2" bash "$here/upload.sh" >/dev/null 2>&1
! grep -q "/raw/" "$tmp/copies" && echo "ok   no raw upload without DRIVE_RAW" || { echo "FAIL raw without flag"; fail=1; }
# P84: p84-watch.sh copies the long-clip runner's final/ and rejected/ to raw/hearthguard-p84/, and DRIVE_RAW includes them.
mkdir -p "$fakehome/hearthguard-p84/final/fire" "$fakehome/hearthguard-p84/rejected" "$fakehome/hearthguard-p84/staged"
rm -f "$tmp/copies"; HOME="$fakehome" RCLONE="$tmp/rclone2" bash "$here/p84-watch.sh" >/dev/null 2>&1; rc=$?
c="$(cat "$tmp/copies" 2>/dev/null)"
grep -q "hearthguard-p84/final -> hearthguard-drive:Hearthguard generated assets/raw/hearthguard-p84/final$" <<<"$c" && echo "ok   p84 watch uploads final/" || { echo "FAIL p84 final: $c"; fail=1; }
grep -q "hearthguard-p84/rejected -> hearthguard-drive:Hearthguard generated assets/raw/hearthguard-p84/rejected$" <<<"$c" && echo "ok   p84 watch uploads rejected/" || { echo "FAIL p84 rejected: $c"; fail=1; }
! grep -q "staged" <<<"$c" && echo "ok   p84 watch skips staged/" || { echo "FAIL p84 staged: $c"; fail=1; }
[ $rc -eq 0 ] && echo "ok   p84 watch exit 0" || { echo "FAIL p84 rc $rc"; fail=1; }
rm -f "$tmp/copies"; HOME="$fakehome" DRIVE_RAW=1 RCLONE="$tmp/rclone2" bash "$here/upload.sh" >/dev/null 2>&1
grep -q "hearthguard-p84/final -> hearthguard-drive:Hearthguard generated assets/raw/hearthguard-p84/final$" "$tmp/copies" && echo "ok   2-hour timer also covers p84" || { echo "FAIL timer p84: $(cat "$tmp/copies")"; fail=1; }
grep -q "p84-watch.path" "$here/install.sh" && grep -q "PathChanged=%h/hearthguard-p84/final" "$here/install.sh" && grep -q "PathChanged=%h/hearthguard-p84/rejected" "$here/install.sh" \
  && echo "ok   install.sh p84 writes the path unit" || { echo "FAIL install p84"; fail=1; }
exit $fail
