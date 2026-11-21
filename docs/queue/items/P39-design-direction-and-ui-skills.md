# P39 — Design direction and UI skills

Status lives in the index (`../README.md`), not here.

## Why

Design is a quarter of the judging score (spec §1). P15 gave the app one consistent but generic look. Before restyling any screen, the project needs one bold, distinctive direction that the owner has picked, and the four UI/UX skills installed so every later item uses the same tools.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1 (judging: Design), §5.5 (app modes and UI), §9 (UI look left to the builder)
- `docs/superpowers/specs/2026-11-20-p15-rules-editor-and-design-polish-design.md` §5.1 (current visual system)
- `web/src/styles.css`, `web/src/ui/shell/Mark.tsx`
- Skills: Anthropic `frontend-design` (anthropics/skills), `ui-ux-pro-max`, Vercel `web-design-guidelines` (vercel-labs/agent-skills), Impeccable (pbakaus/impeccable)

## Decided

- Direction (owner, 2026-11-21): between a bold evolution of the hearth look and a modified identity. Keep the warmth and the meaning colours (teal = on-device, blue = cloud); palette, type, mark and mood may change where the exploration finds something stronger.
- Hackathon rules still bind: English UI, no unlicensed third-party media, logos or fonts. Self-hosted OFL fonts and drawn-for-this-project SVG are fine; no CDN fonts.
- The hub must keep monitoring while the UI changes (P15 anti-goal): no route change away from `/hub`, no browser `alert()`/`confirm()`.
- Install all four skills at project level (`.claude/skills`), but read each SKILL.md and any scripts before installing. Drop any skill that runs unexpected network or shell code, and log why.

## Open question

Which of 2–3 directions, generated with `frontend-design` and `ui-ux-pro-max` and shown as static mockups of the hub, a phone alert and the first screen, does the owner pick?

## Done when

- The four skills are vetted and installed (or a dropped skill is logged with the reason), and they load in a fresh session.
- 2–3 directions are rendered as screenshots; the owner has picked one.
- A design brief `docs/design/brief.md` records the chosen palette (light and dark), type pairing with font licences, mark sketch, motion rules and the signature hybrid visual, for P40–P43 to cite.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` (UI/UX redesign push). Owner chose all four skills (frontend-design, Vercel web-design-guidelines, ui-ux-pro-max, Impeccable) and a direction between "bold evolution" and "modified identity".
- 2026-11-21: **done** (session `48d5991b-f6e1-46ec-9cf8-fb7e12e7da87`, not dispatched). Spec `docs/superpowers/specs/2026-11-21-p39-design-direction-design.md`, plan `docs/superpowers/plans/2026-11-21-p39-design-direction.md`.
  - **Direction:** owner picked "homely", then Lamplight (B) from three sketches (Kitchen table, Lamplight, Handmade), then **Reading lamp** from three skill-made Lamplight variants (`docs/design/directions/{reading-lamp,ember-rings,night-window}.html` + 15 screenshots, plus `baseline-sketch-b.png`). Owner also decided: **the hub is always dark**; phones follow the system theme. Owner approved the brief.
  - **Brief:** `docs/design/brief.md` (palette dark+light with measured contrast, Literata + Atkinson Hyperlegible Next with OFL files in `docs/design/fonts/`, lantern mark `docs/design/mark.svg` / `mark-mono.svg` with 16/32/128/512 px renders, motion rules, "path of light" hybrid visual, critical alert, notes for P40-P43). The mark was changed from the variant (ring handle; T hanger read as a gas cylinder at 16 px).
  - **Skills:** `./scripts/install-design-skills.sh` installs 4 skills at pinned SHAs into gitignored `.claude/skills/`; verdicts in `.claude/skills/README.md`. frontend-design, web-design-guidelines and ui-ux-pro-max kept (ui-ux-pro-max: never `--preview`, it links CDN fonts). **Impeccable installed as guidance only:** its `scripts/` launcher downloads an unreadable native engine that pings impeccable.style and can install edit hooks, so the engine is dropped.
  - **Verified:** installer run twice, `diff -r` empty; all SKILL.md links resolve; fresh headless `claude -p` lists frontend-design, impeccable, ui-ux-pro-max, web-design-guidelines; `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` → 35/35 PASS (checker test: #000/#fff 21.00 PASS, #777/#fff 4.47 FAIL exit 1); fonts confirmed loaded from `file://` in every variant. No `web/` changes.
  - **Final review** (fresh reviewer): 0 Critical/Important. 4 minors re-graded and fixed (light `--ok`/`--warn` darkened to pass AA on parchment; favicon colour rule; `data-theme="dark"` on `<html>` while on `/hub`; mockup animation note). Deferred minors: Atkinson weight 600 not listed in §3; `baseline-sketch.html` rows A/C reference uncommitted fonts and the companion's `toggleSelect`; installed Impeccable SKILL.md still asks sessions to run its absent engine first (degrades via its own fallback); `.gitignore` `.claude/skills/*` would also hide future project skills.
