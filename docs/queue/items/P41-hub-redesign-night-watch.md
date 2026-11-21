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
- 2026-11-21: done. Spec `docs/superpowers/specs/2026-11-21-p41-hub-redesign-design.md`, plan `docs/superpowers/plans/2026-11-21-p41-hub-redesign.md`. Layout "Lamp on top" (owner): hub bar (Nano status, Rules, Sounds, + Add a camera), full-width path of light (three pools, teal→blue→fading line, counts as one sr-only sentence), tiles left (2 columns for 1–2 sources, 3 from 3 sources above 1500 px; 16:9 uncropped), 30rem side column (While you were out + Ask, Events scrolling inside; `contain: size` keeps the page at 1080 px). Tiles: drawn kind icons, "On this laptop" / "Cloud confirmed" where-badges, one breathing tile held for a full 6 s breath (`awake.ts`), critical alarm = 2 px red ring + two pulses. Timeline: where-badges, path text only for pending / dismissed / fail-open. Rules drawer: no all-caps, quiet slide-in. Verified: `cd web && npm test` → 1202 passed; `npm run build` ok; `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` → 49 PASS / 0 FAIL; hub keeps monitoring with the drawer open (test "keeps monitoring while the rules drawer is open"). Screenshots `docs/design/p41/`: `hub-live.png` (5 sources, alarm, awake tile), `hub-empty.png`, `hub-rules-open.png`, `hub-details.png`, `hub-live-1280.png`, `hub-reduced-motion.png`. **Dark only:** *Done when* asked for light and dark, but the hub is always dark (owner, P39; `useHubTheme`), so there is no light hub. Final whole-branch review by a fresh reviewer: no Critical/Important; two Minors re-graded and fixed (awake glow hopping, `role="toolbar"`). Deferred minors (P43): side column spills ~36 px at 1280×800 with one tile + long digest; pools overflow the card below ~680 px; badge `title` repeats old wording; Details link < 36 px; unused `fake` prop on `HybridStrip`; digest empty text says "while you were away"; Ask placeholder should end with "…"; `translate="no"` on "Gemini Nano". Follow-up found: an alarm tile can read "✓ Nothing to report" (tileVerdict prefers the latest router decision over the open alert; brief §7 wants the verdict in red). Session `b75c7b0b-1e3d-4157-b69d-eec341f78700`.
