# P41 — Hub redesign ("night watch")

Status lives in the index (`../README.md`), not here.

## Why

The laptop hub is the main shot of the demo video and the judge path. The hybrid strip ("N on-device checks · M cloud confirmations · 0 frames uploaded without cause") is the project's story, so it should become the signature visual: frames visibly stopping at the home boundary unless something is probably wrong.

## Sources

- `docs/design/brief.md` (from P39)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1, §5.3 (attribution counts), §5.5
- `web/src/ui/hub/` (HubScreen, SourceTile, HybridStrip, EventTimeline, rules/, digest/), `web/src/ui/hub/hub.css`

## Decided

- Direction (owner, 2026-11-21): between a bold evolution of the hearth look and a modified identity. Keep the warmth and the meaning colours (teal = on-device, blue = cloud); palette, type, mark and mood may change where the exploration finds something stronger.
- Hackathon rules still bind: English UI, no unlicensed third-party media, logos or fonts. Self-hosted OFL fonts and drawn-for-this-project SVG are fine; no CDN fonts.
- The hub must keep monitoring while the UI changes (P15 anti-goal): no route change away from `/hub`, no browser `alert()`/`confirm()`.
- Visual only: no router or inference changes. Data and props stay as they are.

## Open question

What layout gives the camera tiles, the hybrid flow and the timeline equal weight at 1920×1080 video size?

## Done when

- Hub, tiles, hybrid strip, timeline, rules drawer, digest and Ask-your-home are restyled to the brief.
- Screenshots at 1920×1080 in light and dark, with live sources and with no sources, are in this Log.
- `cd web && npm test` and `npm run build` pass, and the hub still monitors while the drawer is open.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` (UI/UX redesign push). Owner chose all four skills (frontend-design, Vercel web-design-guidelines, ui-ux-pro-max, Impeccable) and a direction between "bold evolution" and "modified identity".
