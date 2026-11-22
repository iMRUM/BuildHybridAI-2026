#!/usr/bin/env bash
# Offline test for upload.sh: a fake rclone records its arguments.
set -u
here="$(cd "$(dirname "$0")" && pwd)"; tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT; fail=0
printf '#!/usr/bin/env bash\n[ "$1" = listremotes ] && { echo "${FAKE_REMOTES:-hearthguard-drive:}"; exit 0; }\nprintf "%%s\\n" "$@" > "%s/args"\n' "$tmp" > "$tmp/rclone"; chmod +x "$tmp/rclone"
RCLONE="$tmp/rclone" bash "$here/upload.sh" --dry-run >/dev/null 2>&1
main="$(cd "$(git -C "$here" rev-parse --git-common-dir)/.." && pwd)"
args="$(cat "$tmp/args" 2>/dev/null)"
grep -qx copy <<<"$args" && echo "ok   uses rclone copy (never sync)" || { echo "FAIL copy"; fail=1; }
grep -qx "$main/assets/generated" <<<"$args" && echo "ok   source is the main checkout's assets/generated" || { echo "FAIL source: $args"; fail=1; }
grep -qx "hearthguard-drive:Hearthguard generated assets" <<<"$args" && echo "ok   destination folder" || { echo "FAIL dest"; fail=1; }
grep -qx -- "--dry-run" <<<"$args" && echo "ok   passes --dry-run through" || { echo "FAIL dry-run"; fail=1; }
FAKE_REMOTES="other:" RCLONE="$tmp/rclone" bash "$here/upload.sh" >/dev/null 2>&1; [ $? -eq 2 ] && echo "ok   missing remote exits 2" || { echo "FAIL missing remote"; fail=1; }
exit $fail
