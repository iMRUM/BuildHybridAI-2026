# Design skills (P39)

Four UI/UX skills that P40–P43 use. The copies are **not committed** (one source repo has no
top-level licence, and vendored copies would be noise in the judged repo). Install them with:

```bash
./scripts/install-design-skills.sh
```

The script downloads each skill at the pinned commit below and copies files only. It never runs
any skill's code. Vetted 2026-11-21 by reading every `SKILL.md` and every script each one runs.

| skill | source | path in repo | commit | licence | verdict |
|---|---|---|---|---|---|
| `frontend-design` | anthropics/skills | `skills/frontend-design` | `e4bb5d9` | Apache-2.0 (`LICENSE.txt` in folder) | **keep**: prose guidance only, no scripts, no network |
| `web-design-guidelines` | vercel-labs/agent-skills | `skills/web-design-guidelines` | `5a37a63` | MIT (package.json; no top-level LICENSE file) | **keep**: rules bundled in `references/command.md`, explicitly "do not fetch rules from the network" |
| `ui-ux-pro-max` | nextlevelbuilder/ui-ux-pro-max-skill | `.claude/skills/ui-ux-pro-max` | `f76d165` | MIT | **keep with a note** (below) |
| `impeccable` | pbakaus/impeccable | `.claude/skills/impeccable` | `b49177d` | Apache-2.0 | **guidance only**: `SKILL.md` + `reference/`; `scripts/` (the engine) not installed (below) |

## Notes

**ui-ux-pro-max.** Its searches run a bundled Python script over local CSV data
(`python3 .claude/skills/ui-ux-pro-max/scripts/search.py "<query>" --domain <domain>`). Read: no
network, no subprocess, no installs; `--persist` writes design-system files only under the
`--output-dir` you pass. The installer rewrites `${CLAUDE_PLUGIN_ROOT}/` out of `SKILL.md` so the
paths work from the repo root. **Do not use `--preview`**: the HTML it writes links Google Fonts from
the CDN, which the hackathon constraints rule out (self-host OFL fonts instead).

**impeccable — engine dropped.** The skill's `scripts/impeccable` launcher downloads a native engine
binary from GitHub releases (checksum-verified, but a binary cannot be read before running), and the
engine talks to `impeccable.style` (design-choice "pings", optional critique sync), and can install
an edit hook that runs on every file change. That is network and shell behaviour beyond what the
item allows, so only the written guidance is installed. Engine verbs in its docs
(`scripts/impeccable shot|detect|live|hooks|…`) are therefore unavailable: use the reference docs
directly (`reference/critique.md`, `reference/polish.md`, `reference/audit.md`, …) and take
screenshots with Playwright instead of `impeccable shot`.
