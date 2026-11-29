#!/usr/bin/env bash
# Checks that every repo path a Markdown file points at exists.
# Usage: check-doc-links.sh <file.md>...
# A pointer is a backticked token or a [text](target) link that looks like a
# relative repo path: it contains "/" or ends in a file extension, and has no
# scheme, spaces, braces, globs or placeholders. Paths resolve from the repo root,
# or from the Markdown file's own folder for [text](target) links.
# Exit 1 and list missing paths, 0 when all exist, 2 on usage errors.
set -u
if [ $# -eq 0 ]; then echo "usage: check-doc-links.sh <file.md>..." >&2; exit 2; fi
root="$(git rev-parse --show-toplevel)" || exit 2
missing=0

looks_like_path() {
  local p="$1"
  case "$p" in
    *://*|*' '*|*'{'*|*'}'*|*'*'*|*'<'*|*'>'*|*'$'*|'#'*|mailto:*|'') return 1 ;;
    -*|@*|*'('*|*')'*|*'='*|*'@'*|*','*) return 1 ;;
  esac
  case "$p" in
    */*|*.ts|*.tsx|*.md|*.json|*.sh|*.rules|*.mjs|*.js|*.py|*.yaml|*.yml) return 0 ;;
  esac
  return 1
}

check() {
  local md="$1" p="$2" base="$3" clean
  clean="${p%%#*}"; clean="${clean%%:*}"; clean="${clean%/}"
  [ -z "$clean" ] && return
  # A package name such as firebase/ai: a slash, no file extension, and a first
  # segment that is not a repo entry. Anything with an extension is always checked.
  case "$clean" in
    */*) [ "$base" = "$root" ] && [[ "${clean##*/}" != *.* ]] && [ ! -e "$root/${clean%%/*}" ] && return ;;
  esac
  # Gitignored local files (web/.env.local) are named on purpose and never committed.
  git -C "$root" check-ignore -q --no-index "$clean" 2>/dev/null && return
  if [ ! -e "$base/$clean" ] && [ ! -e "$root/$clean" ]; then
    echo "$md: missing $p"; missing=1
  fi
}

for md in "$@"; do
  [ -r "$md" ] || { echo "cannot read $md" >&2; exit 2; }
  dir="$(cd "$(dirname "$md")" && pwd)"
  # Skip fenced code blocks (commands and diagrams are not pointers).
  body="$(awk '/^```/{f=!f; next} !f' "$md")"
  while IFS= read -r tok; do
    looks_like_path "$tok" && check "$md" "$tok" "$root"
  done < <(printf '%s\n' "$body" | grep -oE '`[^`]+`' | tr -d '`')
  while IFS= read -r tok; do
    looks_like_path "$tok" && check "$md" "$tok" "$dir"
  done < <(printf '%s\n' "$body" | grep -oE '\]\([^)]+\)' | sed -E 's/^\]\(//; s/\)$//')
done
exit $missing
