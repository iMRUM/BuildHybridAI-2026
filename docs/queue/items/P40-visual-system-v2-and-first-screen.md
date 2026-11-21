# P40 — Visual system v2 and first screen

Status lives in the index (`../README.md`), not here.

## Why

Every screen draws on the shared tokens and components in `styles.css`. The new direction has to land there first, together with the first screen a judge sees (mode picker and sign-in, "Try the demo"), which decides the first impression in about five seconds.

## Sources

- `docs/design/brief.md` (from P39)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1, §5.5, §2 item 5 (Try the demo)
- `docs/superpowers/specs/2026-11-20-p15-rules-editor-and-design-polish-design.md` §5.1–§5.2
- `web/src/styles.css`, `web/src/ui/shell/`

## Decided

- Direction (owner, 2026-11-21): between a bold evolution of the hearth look and a modified identity. Keep the warmth and the meaning colours (teal = on-device, blue = cloud); palette, type, mark and mood may change where the exploration finds something stronger.
- Hackathon rules still bind: English UI, no unlicensed third-party media, logos or fonts. Self-hosted OFL fonts and drawn-for-this-project SVG are fine; no CDN fonts.
- The hub must keep monitoring while the UI changes (P15 anti-goal): no route change away from `/hub`, no browser `alert()`/`confirm()`.
- Fonts are self-hosted from `web/public` with their OFL licence file next to them.
- Motion respects `prefers-reduced-motion`.

## Open question

Which motion stays tasteful, and cheap, while the hub runs inference all the time?

## Done when

- New tokens, font, mark and motion primitives are in `styles.css` and the shell; no screen uses a removed token (grep is clean).
- Mode picker, sign-in and header are restyled; screenshots in light, dark and reduced motion are in this Log.
- `cd web && npm test` and `npm run build` pass.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` (UI/UX redesign push). Owner chose all four skills (frontend-design, Vercel web-design-guidelines, ui-ux-pro-max, Impeccable) and a direction between "bold evolution" and "modified identity".
