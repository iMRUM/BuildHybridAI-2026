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
