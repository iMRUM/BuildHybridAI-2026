# P42 — Phone screens redesign

Status lives in the index (`../README.md`), not here.

## Why

The Pixel 7a camera node and the alert it receives appear in the video's fire scene. A critical alert has to read at a glance and feel urgent without looking alarming for nothing.

## Sources

- `docs/design/brief.md` (from P39)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4 (actions and alerts), §5.5
- `web/src/ui/node/`, `web/src/ui/alerts/`, `web/src/ui/household/`

## Decided

- Direction (owner, 2026-11-21): between a bold evolution of the hearth look and a modified identity. Keep the warmth and the meaning colours (teal = on-device, blue = cloud); palette, type, mark and mood may change where the exploration finds something stronger.
- Hackathon rules still bind: English UI, no unlicensed third-party media, logos or fonts. Self-hosted OFL fonts and drawn-for-this-project SVG are fine; no CDN fonts.
- The hub must keep monitoring while the UI changes (P15 anti-goal): no route change away from `/hub`, no browser `alert()`/`confirm()`.
- Touch targets of at least 44 px; checked on the real Pixel 7a.

## Open question

What do a critical alert, its detail (snapshot or clip, acknowledge, escalation countdown) and the camera-node screen look like?

## Done when

- Node, alerts feed, alert detail, household and join screens are restyled to the brief.
- Pixel 7a screenshots of the node and of a critical alert are in this Log.
- `cd web && npm test` and `npm run build` pass.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` (UI/UX redesign push). Owner chose all four skills (frontend-design, Vercel web-design-guidelines, ui-ux-pro-max, Impeccable) and a direction between "bold evolution" and "modified identity".
