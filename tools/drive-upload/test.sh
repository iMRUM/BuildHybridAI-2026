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
exit $fail
