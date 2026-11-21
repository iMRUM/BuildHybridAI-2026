# P39 — Design direction and UI skills (design)

Queue item: `docs/queue/items/P39-design-direction-and-ui-skills.md`. Status: draft for owner approval.

## Chain instructions (carry into the plan)

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P39` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## 1. Intent and why

Design is a quarter of the judging score (project spec §1: "a complete, coherent product experience"). P15 left the app consistent but generic: system font, off-white, orange accent, shield mark. P39 fixes one distinctive direction **before** P40–P43 restyle anything, and installs the four design skills so every later item uses the same tools. Its output is a brief that P40 (tokens, fonts, mark, first screen), P41 (hub), P42 (phone screens) and P43 (audit) cite without asking the owner again.

**What the owner wants it to feel like (owner, 2026-11-21): homely.** Of three sketched homely directions (A "Kitchen table", B "Lamplight", C "Handmade"), the owner picked **B, Lamplight**: the house in the evening, a lamp left on while you're away. The owner then chose to have the skills generate 2–3 variations *within* Lamplight and pick again, rather than polish B directly.

## 2. Goals, non-goals, anti-goals

**Goals**
- The four skills (Anthropic `frontend-design`, `ui-ux-pro-max`, Vercel `web-design-guidelines`, Impeccable) are vetted, installed at project level under `.claude/skills/`, and load in a fresh session. A skill that runs unexpected network or shell code is dropped and the reason logged.
- 2–3 Lamplight variants, generated with `frontend-design` and `ui-ux-pro-max`, rendered as screenshots; the owner picks one (mixing allowed).
- `docs/design/brief.md` records the chosen palette (dark and light), type pairing with font licences, the mark, motion rules and the signature hybrid visual, precise enough for P40–P43 to implement without the owner.

**Non-goals**
- No change to the app (`web/`). P40 applies the brief.
- No new screens or features. The mockups show existing screens only.

**Anti-goals** (a failure even if the files exist)
- A brief vague enough that P40–P43 each reinterpret it ("warm, cosy colours").
- Any CDN font, unlicensed font, third-party logo or unlicensed media in the brief or mockups.
- Committing a third-party skill whose licence does not allow redistribution in a public Apache-2.0 repo.
- A look that reads as surveillance or a security console. Homely is the point.

## 3. Constraints

- Hackathon rules (queue README): English UI; no unlicensed third-party media, logos or fonts; no secrets.
- Fonts: OFL (or similarly permissive) only, self-hosted later from `web/public` with the licence file next to them. No CDN fonts.
- Meaning colours stay: **teal = on-device**, **blue = cloud**. Both must work on the walnut dark and the light variant.
- The hub must keep monitoring while the UI changes (P15 anti-goal): the brief must not call for route changes away from `/hub` or browser `alert()`/`confirm()`.
- Motion must respect `prefers-reduced-motion` and stay cheap while the hub runs inference all the time (P40's open question; the brief answers it).
- Text contrast WCAG AA (4.5:1 body, 3:1 large text and UI) in both themes. The brief lists the measured ratios for its text/background pairs.
- Deadline pressure: submission 2026-11-29. P39 should take hours, not days.

## 4. Approaches

Considered for finishing the direction:

1. **Use B as picked, refine it into one reference.** A/B/C count as the 2–3 directions. *Trade-off:* fastest, but the directions came from hand sketches, not the skills.
2. **Skill-made variants of B, owner picks again.** **Chosen by the owner.** *Trade-off:* follows the item's wording, and may find a stronger Lamplight than the sketch, at the cost of one more review round.
3. (Dropped) Re-open the mood with skill-generated directions across A/B/C. The owner has already picked the mood.

Considered for installing the skills:

1. **Gitignored copies plus a committed install script pinned to commit SHAs (builder's call, stated to the owner).** The Vercel `agent-skills` repo has no top-level licence, so a copy cannot safely go into the public repo; a script keeps the repo clean and makes installs reproducible.
2. Commit the skill folders. Rejected: licence risk for at least one, and noise in the judged repo.

## 5. Design

### 5.1 Lamplight core (fixed across all variants)

From the owner's pick and the playback the owner approved:
- **Dark is the main look.** Walnut-brown background, warm cream text, amber as the brand colour (the lamp). The hub and the video use dark.
- **The hub is always dark (owner, 2026-11-21).** `/hub` uses the dark palette whatever the system setting, so judges always see the main look. The brief tells P40 to scope this (for example a `data-theme="dark"` on the hub layout), not only the media query.
- **Light "daytime" variant.** Warm parchment, same amber family and meaning colours. Phone screens and the first screen follow the system setting (`prefers-color-scheme`), as today.
- **Glow means "awake".** A soft amber glow marks live, watching things (the active tile, "Nano ready"). Teal and blue get a faint glow in the on-device → cloud flow. Glow is the motion idea: slow, quiet, off under reduced motion.
- **Alerts break the calm.** A critical alert is the only loud element: a solid red block. Everything else stays quiet so it stands out.
- **Mark: a lantern with a flame** replaces the shield. A lantern is "a light kept on".
- Sketch reference (the owner's pick): `.superpowers/brainstorm/*/content/homely-directions.html` row B. It gets copied into `docs/design/directions/` as the baseline (5.3).

### 5.2 Skills: vet and install

For each of the four skills:
1. Fetch the source at a pinned commit into the scratchpad (not the repo). Sources: `anthropics/skills` → `skills/frontend-design`; `vercel-labs/agent-skills` → `skills/web-design-guidelines`; `nextlevelbuilder/ui-ux-pro-max-skill` → its Claude skill folder; `pbakaus/impeccable` → its Claude skill folder only (the repo also holds a CLI, Rust crates and editor extensions, which are not installed).
2. Read `SKILL.md` and every script or referenced file it runs. Flag: network calls (what URL, why), shell commands, writes outside the project, telemetry, installs (`npm`/`pip`/`curl | sh`).
3. Decide: **keep** (only expected behaviour; for example, fetching a public guidelines file the skill documents is expected), **keep with a note**, or **drop** (unexpected network or shell code). A dropped skill is logged with the reason in the P39 Log and the brief.
4. Install kept skills into `.claude/skills/<name>/`. Add `.claude/skills/` to `.gitignore`, except a committed `.claude/skills/README.md` that names each skill, its source, licence, pinned SHA and vetting verdict.
5. Commit `scripts/install-design-skills.sh`: idempotent, downloads each kept skill at its pinned SHA into `.claude/skills/`, and does not run any skill's own code.
6. Verify they load in a fresh session: run a headless `claude -p` in the worktree that lists the available skills, and check all kept skills appear. Record the output in the Log.

### 5.3 Variants (2–3 within Lamplight)

- Generate with `frontend-design` (aesthetic direction, type, composition) and `ui-ux-pro-max` (its palette, font-pairing and UX-guideline searches). Each variant must keep 5.1 and differ on the points that matter most:
  - **type pairing** (serif heading + readable body; all OFL),
  - **the lantern mark** (drawn for this project as SVG),
  - **the signature hybrid visual**: how "Motion → On this laptop → Cloud · Pictures that left home" is drawn,
  - exact walnut, amber and meaning-colour values.
- Each variant is one static HTML file in `docs/design/directions/<variant>.html` with the three screens the item names: the **hub** at 1920×1080 (header, 2–4 camera tiles with one in alarm, the hybrid flow, the timeline), a **phone critical alert** at the Pixel 7a viewport (412×915), and the **first screen** (mode picker). Each in dark and light.
- Content is the app's real wording and real event types (fire unattended, cat on the counter → bark, baby crying, person fallen). Camera images are drawn SVG shapes, not photos.
- Fonts for the mockups live in `docs/design/fonts/` with their `OFL.txt`; mockups load them with relative `@font-face`, never a CDN.
- Screenshots: render each file with Playwright (already in the toolset) to `docs/design/directions/<variant>-{hub,alert,first}-{dark,light}.png`. Row B of the original sketch is also screenshotted as the baseline.
- Show the variants to the owner side by side in the visual companion, then ask the pick with `AskUserQuestion` (one option per variant; mixing via "Other").

### 5.4 The brief (`docs/design/brief.md`)

Written after the pick. Sections, each concrete:
1. **Direction in one paragraph**, plus do/don't (for example, "glow only marks live things", "no red except for danger").
2. **Palette.** A table of tokens for dark and light, using P15's token names (`--bg --fg --muted --line --card --accent --accent-fg --error --ok --warn --crit --cloud --device --tile-bg --warn-bg --error-bg --info-bg`) plus any new ones (for example `--glow`), with hex values, and the measured contrast ratio for each text/background pair. P40 maps these onto `web/src/styles.css`.
3. **Type.** Heading and body families, weights used, size scale (mapped onto `--t-sm…--t-xl`), the font files to self-host, each font's licence and its source URL.
4. **Mark.** The final lantern SVG committed as `docs/design/mark.svg` (works at 16 px and 512 px, single colour and two colour), plus the app-icon guidance for `web/public/icons`.
5. **Motion.** Which elements animate, durations and easing, CSS-only (opacity, transform, box-shadow), no continuous JS animation on the hub, and the reduced-motion fallback (static glow).
6. **Signature hybrid visual.** How the on-device → cloud flow and "pictures that left home" are drawn on the hub, and how a tile shows where its last verdict was decided.
7. **Critical alert.** How the phone alert and the hub's alarm tile look, to keep "alerts break the calm".
8. **Per-item notes** for P40, P41, P42 and P43 (what each must take from the brief), and which skills each should use (for example, P43 runs `web-design-guidelines` and Impeccable's critique).
9. **Skills**: the installed skills with verdicts (copied from `.claude/skills/README.md`).

## 5.5 Builder's calls (settled after the builder check)

- **Skill scripts.** A local, offline script that a skill documents as its main feature (for example `ui-ux-pro-max`'s Python search over bundled CSV data) counts as expected. It may run during this session once read. "Unexpected" means undocumented network calls, telemetry, package installs or writes outside the project. The install script only downloads files; it never runs skill code. If a skill is dropped, the variants go ahead with the skills that remain (at least `frontend-design`), and the drop is logged. The owner is not asked unless `frontend-design` itself is dropped.
- **Layout is not decided here.** All variants use one fixed hub layout (today's: tiles grid, hybrid strip, timeline at the side) and vary only colour, type, mark, glow and the hybrid visual, so they compare fairly. The hub layout stays P41's open question.
- **Wording.** Mockups use the app's current strings (the hybrid strip's "on-device checks · cloud confirmations · frames uploaded" wording, event titles, buttons). The sketch's "Motion → On this laptop → Cloud · Pictures that left home" phrasing describes the visual idea; the brief may *suggest* copy for P41 and mark it as a suggestion.
- **Second checkpoint.** After the pick, the owner sees a one-screen summary of the brief and the final `mark.svg`, and approves it before P39 closes. It's a short look, so P40 can start the same day.

## 6. Left to the builder

- Exact variant names, and whether there are 2 or 3 (3 preferred if they really differ).
- Which OFL fonts to try, beyond "serif heading + highly readable body".
- How exactly to drive each skill (prompts, which `ui-ux-pro-max` searches).
- Playwright script details and where it lives (scratchpad is fine; only the PNGs and HTML are committed).
- The pinned SHAs (latest commit at install time).

## 7. Done when (from the item)

- The four skills are vetted and installed, or a dropped skill is logged with the reason, and they load in a fresh session.
- 2–3 Lamplight variants are rendered as screenshots and the owner has picked one.
- `docs/design/brief.md` records palette (light and dark), type pairing with licences, mark, motion rules and the signature hybrid visual.
