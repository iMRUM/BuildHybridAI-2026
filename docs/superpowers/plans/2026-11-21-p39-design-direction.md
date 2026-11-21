# P39 Design Direction and UI Skills Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Vet and install four design skills, generate 2–3 Lamplight variants the owner picks from, and write `docs/design/brief.md` for P40–P43.

**Architecture:** No app code changes. Skills go to gitignored `.claude/skills/`, reproduced by a committed pinned install script. Variants are static HTML in `docs/design/directions/` with self-hosted OFL fonts in `docs/design/fonts/`, screenshotted with Playwright. The brief and `docs/design/mark.svg` record the picked direction, with contrast checked by a small script.

**Tech Stack:** bash, curl, GitHub API (`gh`), Playwright (Node, from `web/node_modules` or the Playwright MCP), static HTML/CSS/SVG.

**Spec:** `docs/superpowers/specs/2026-11-21-p39-design-direction-design.md`

## Global Constraints

- Already in the item's worktree; do not create another. Ask choices and approvals with `AskUserQuestion`. Run `/pick done P39` before `superpowers:finishing-a-development-branch`.
- English only. No CDN fonts, no unlicensed fonts, logos or media. Fonts are OFL with `OFL.txt` alongside.
- Teal = on-device, blue = cloud, in both themes.
- Hub is always dark; phone screens and first screen follow `prefers-color-scheme`.
- No change under `web/`.
- WCAG AA: 4.5:1 body text, 3:1 large text and UI parts.
- Mockups use the app's current strings and today's hub layout (spec §5.5).
- Never run a skill's own code from the install script.

## Review Focus

1. A skill folder that references files outside itself (Impeccable pointing at its CLI or `../` paths): installed copy breaks silently. Task 1 checks every relative path in each SKILL.md resolves inside the installed folder.
2. Install script run twice, or run with no network: must be idempotent and fail loudly, not leave a half folder. Task 1 runs it twice and diffs.
3. Mockup opened from disk (file://) instead of a server: fonts must still load (relative paths). Task 2 screenshots via `file://`.
4. Meaning colours (teal/blue) on the light parchment: likely to fail AA. Task 3 contrast script covers both themes.
5. Mark at 16 px: a detailed lantern turns to mush. Task 3 renders the mark at 16/32/512 px and the owner sees it.

---

### Task 1: Vet and install the four skills

**Files:**
- Create: `scripts/install-design-skills.sh`, `.claude/skills/README.md`
- Modify: `.gitignore` (add `.claude/skills/*` and `!.claude/skills/README.md`)

**Interfaces:**
- Produces: installed folders `.claude/skills/{frontend-design,ui-ux-pro-max,web-design-guidelines,impeccable}` (or fewer, dropped ones logged); README table `| skill | source repo | path | SHA | licence | verdict | notes |`.

- [ ] **Step 1:** For each repo, get the latest commit SHA (`gh api repos/<r>/commits/HEAD --jq .sha`) and locate the Claude skill folder (`anthropics/skills:skills/frontend-design`, `vercel-labs/agent-skills:skills/web-design-guidelines`, ui-ux-pro-max and impeccable: find the folder holding `SKILL.md` for Claude, e.g. `.claude/skills/*`).
- [ ] **Step 2:** Download each folder at its SHA into the scratchpad (`gh api` tarball or contents). Read every SKILL.md and every script/file it references. Record per skill: network calls (URL, purpose), shell commands, installs, writes outside project, telemetry. Verdict per spec §5.2/§5.5.
- [ ] **Step 3:** Write `scripts/install-design-skills.sh`: `set -euo pipefail`; per kept skill, download the tarball at the pinned SHA to a temp dir, extract only the skill folder, then atomically replace `.claude/skills/<name>` (`mv` from temp). No skill code executed.
- [ ] **Step 4:** Run it twice. Expected: both succeed; `diff -r` of a copy taken after run 1 vs after run 2 is empty.
- [ ] **Step 5:** For each installed SKILL.md, list relative file references (`grep -oE '\]\(([^)#]+)\)|`[a-z_./-]+\.(md|py|csv|json|sh)`'`) and check each exists under the skill folder. Expected: all resolve, or a fix/note in README.
- [ ] **Step 6:** Write `.claude/skills/README.md` (table above + install command) and the `.gitignore` lines. Check: `git status --porcelain .claude` shows only README.
- [ ] **Step 7:** Fresh-session load: `claude -p "List the names of every skill available to you whose name contains frontend-design, ui-ux-pro-max, web-design-guidelines or impeccable. Names only." --max-turns 1` in the worktree. Expected: all kept skills named. Save output for the Log.
- [ ] **Step 8:** Commit `scripts/install-design-skills.sh .claude/skills/README.md .gitignore`.

### Task 2: Generate and render 2–3 Lamplight variants

**Files:**
- Create: `docs/design/fonts/<Family>.ttf` + `docs/design/fonts/OFL-<Family>.txt` per font used; `docs/design/directions/baseline-b.html`; `docs/design/directions/<variant>.html` ×2–3; `docs/design/directions/*.png`
- Scratch (not committed): the Playwright screenshot script.

**Interfaces:**
- Consumes: installed `frontend-design`, `ui-ux-pro-max` (Task 1).
- Produces: per variant one HTML with a `?theme=dark|light` switch (or two `data-theme` sections) and three screens selectable by `#hub`, `#alert`, `#first` anchors; PNGs named `<variant>-{hub,alert,first}-{dark,light}.png`. Hub screen always dark (light hub not rendered).

- [ ] **Step 1:** Copy row B of `.superpowers/brainstorm/*/content/homely-directions.html` into `docs/design/directions/baseline-b.html` (relative font paths).
- [ ] **Step 2:** Read today's strings: hybrid strip, event titles, mode picker and alert detail text in `web/src/ui/hub/HybridStrip.tsx`, `web/src/ui/shell/ModePicker.tsx`, `web/src/ui/alerts/AlertDetail.tsx`, `web/src/rules` built-ins. Use them verbatim in mockups.
- [ ] **Step 3:** Invoke `frontend-design` and run `ui-ux-pro-max` searches (palette, font pairing, UX for dashboard + alert) with the Lamplight core (spec §5.1) as the brief. Choose 2–3 variants differing on type pairing, lantern mark, hybrid visual and exact colours. Fonts: OFL only; download from `google/fonts` `ofl/<family>/` with its `OFL.txt`.
- [ ] **Step 4:** Build each variant HTML: hub at 1920×1080 (header, 3 tiles with one in alarm, hybrid strip, timeline, today's layout), phone alert at 412×915, first screen at 412×915; reduced-motion media query present.
- [ ] **Step 5:** Screenshot via Playwright from `file://` URLs. Expected: PNG count = (variants + baseline) × 5 (hub dark, alert ×2, first ×2); open two PNGs and confirm the custom fonts rendered (not fallback serif).
- [ ] **Step 6:** Commit `docs/design/`.

### Task 3: Owner pick, brief, mark, contrast

**Files:**
- Create: `docs/design/brief.md`, `docs/design/mark.svg`, `scripts/contrast-check.mjs`

**Interfaces:**
- Consumes: Task 2 PNGs/HTML; owner's pick.
- Produces: `contrast-check.mjs` reads a JSON array of `{name, fg, bg, min}` from argv file and prints ratio + PASS/FAIL per pair, exit 1 on any FAIL. Brief sections 1–9 exactly as spec §5.4.

- [ ] **Step 1:** Show variants side by side in the visual companion (a page embedding the PNGs from `/files/`). Ask the pick with `AskUserQuestion` (one option per variant).
- [ ] **Step 2:** Write `contrast-check.mjs` (WCAG relative-luminance formula). Test: `#000` on `#fff` → 21.00 PASS; `#777` on `#fff` with min 4.5 → 4.48 FAIL, exit 1.
- [ ] **Step 3:** Finalise tokens for dark and light (P15 token names + `--glow`), run the checker over every text/background pair incl. `--device`/`--cloud` on `--card` and `--bg`; adjust until all PASS. Paste the output into the brief.
- [ ] **Step 4:** Write `docs/design/mark.svg` (viewBox 0 0 32 32, uses `currentColor` + one accent). Render at 16/32/512 px to PNGs in `docs/design/`.
- [ ] **Step 5:** Write `docs/design/brief.md` (spec §5.4 sections 1–9; hub-always-dark scoping note for P40; skills verdict table copied from `.claude/skills/README.md`; copy suggestions marked as suggestions).
- [ ] **Step 6:** Show the owner a one-screen brief summary + mark renders; `AskUserQuestion` Approve / Not yet.
- [ ] **Step 7:** Commit.

### Task 4: Close the item

- [ ] **Step 1:** Run `/pick done P39` (verifies Done when, Log, knowledge log, index), then finishing.
