# P43 — Design audit and polish pass

Status lives in the index (`../README.md`), not here.

## Why

After the restyle, a correctness pass (accessibility, states, focus, contrast) and a taste pass (critique, polish, delight) catch what the screen-by-screen work missed, before the video freezes the look.

## Sources

- `docs/design/brief.md` (from P39)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1 (Design), §8 (polished enough to win on design)
- `web/src/ui/`, `web/src/styles.css`
- Skills: Vercel `web-design-guidelines`, Impeccable (`critique`, `polish`, `delight`)

## Decided

- Direction (owner, 2026-11-21): between a bold evolution of the hearth look and a modified identity. Keep the warmth and the meaning colours (teal = on-device, blue = cloud); palette, type, mark and mood may change where the exploration finds something stronger.
- Hackathon rules still bind: English UI, no unlicensed third-party media, logos or fonts. Self-hosted OFL fonts and drawn-for-this-project SVG are fine; no CDN fonts.
- The hub must keep monitoring while the UI changes (P15 anti-goal): no route change away from `/hub`, no browser `alert()`/`confirm()`.

## Open question

Which findings get fixed now and which get logged as accepted?

## Done when

- The `web-design-guidelines` audit of `web/src/ui` is run; every critical finding is fixed and the rest are fixed or logged with a reason.
- Impeccable critique and polish are applied to the hub and the phone alert.
- Text contrast meets WCAG AA in light and dark (checked, with numbers in this Log).
- `cd web && npm test` and `npm run build` pass, and the hosted build is deployed for P19.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` (UI/UX redesign push). Owner chose all four skills (frontend-design, Vercel web-design-guidelines, ui-ux-pro-max, Impeccable) and a direction between "bold evolution" and "modified identity".
