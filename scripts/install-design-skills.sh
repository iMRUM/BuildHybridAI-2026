#!/usr/bin/env bash
# Install the vetted design skills (P39) into .claude/skills/ at pinned commits.
# The copies are gitignored; this script is how a fresh checkout gets them.
# It only downloads and copies files. It never runs any skill's own code.
# Verdicts and reasons: .claude/skills/README.md. Needs: gh (authenticated) or curl, tar.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$ROOT/.claude/skills"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# name | repo | commit | folder in repo | paths inside the folder to keep (space-separated, "." = all)
SKILLS=(
  "frontend-design|anthropics/skills|e4bb5d960d87126ff3b3a8af1a104b7db67560ba|skills/frontend-design|."
  "web-design-guidelines|vercel-labs/agent-skills|5a37a6329fbad3666c3207392a6a7c0110e92efb|skills/web-design-guidelines|."
  "ui-ux-pro-max|nextlevelbuilder/ui-ux-pro-max-skill|f76d1653d7467fc11fb9d9d79295a421c92ab958|.claude/skills/ui-ux-pro-max|SKILL.md references data scripts"
  # Impeccable: guidance only. scripts/ is left out: its launcher downloads a native engine
  # binary and the engine talks to impeccable.style (choice pings, critique sync).
  "impeccable|pbakaus/impeccable|b49177d32788f2dc585c42831d845dacf1ebed2c|.claude/skills/impeccable|SKILL.md reference"
)

download() { # repo sha out.tgz
  if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
    gh api "repos/$1/tarball/$2" > "$3"
  else
    curl -fsSL "https://codeload.github.com/$1/tar.gz/$2" -o "$3"
  fi
}

mkdir -p "$DEST"
for row in "${SKILLS[@]}"; do
  IFS='|' read -r name repo sha folder keep <<<"$row"
  work="$TMP/$name"; mkdir -p "$work/src" "$work/out"
  download "$repo" "$sha" "$work/src.tgz"
  tar -xzf "$work/src.tgz" -C "$work/src" --strip-components=1
  [ -f "$work/src/$folder/SKILL.md" ] || { echo "error: $name: no SKILL.md at $folder" >&2; exit 1; }
  for p in $keep; do cp -R "$work/src/$folder/$p" "$work/out/"; done
  if [ "$name" = "ui-ux-pro-max" ]; then
    # Its SKILL.md assumes a plugin install; at project level the scripts sit under the repo root.
    sed -i.bak 's#\${CLAUDE_PLUGIN_ROOT}/##g' "$work/out/SKILL.md" && rm "$work/out/SKILL.md.bak"
  fi
  echo "$repo@$sha ($folder)" > "$work/out/.source"
  rm -rf "$DEST/$name.new"; mv "$work/out" "$DEST/$name.new"
  rm -rf "$DEST/$name"; mv "$DEST/$name.new" "$DEST/$name"
  echo "installed $name ($repo@${sha:0:7})"
done
