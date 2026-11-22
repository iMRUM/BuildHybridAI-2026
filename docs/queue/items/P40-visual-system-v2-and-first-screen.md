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
- 2026-11-21: done (session `66ae19da-4708-4d24-bf06-8f2c81f4bccd`). Spec `docs/superpowers/specs/2026-11-21-p40-visual-system-v2-design.md`, plan `docs/superpowers/plans/2026-11-21-p40-visual-system-v2.md`.
  - **Changed:** Lamplight tokens in `web/src/styles.css` (light on `:root`, dark under the system scheme and `:root[data-theme="dark"]`, banner tints, `--t-2xl`, font and motion tokens). `useHubTheme` forces dark on `<html>` while on `/hub` and restores it on leaving, including both per-scheme `theme-color` metas. Latin-subset WOFF2 Literata (155 KB) and Atkinson Next (32 KB) are in `web/public/fonts` with their OFL files (`scripts/subset-fonts.py`). Lantern `Mark`, `favicon.svg` with a dark-scheme switch, app icons on walnut (`scripts/make-icons.py`), manifest colours `#1b1510`. Motion primitives: `.awake` (6 s opacity breathing on `::after`), `.glow-static`, `.alarm-pulse`, response transitions and a reduced-motion block. Header, sign-in and mode picker restyled. `FirstScreenFooter` ("Try the demo" + "Pictures stay home unless something is wrong.") sits on sign-in and the mode picker and stays empty until P14 passes an action (owner's choice). `color: var(--crit)` remapped to `--crit-text` (rings to `--crit-line`) in hub/alerts/node CSS. Skip link, `translate="no"` brand, `touch-action`, checkbox accent. Fixed an invalid XML comment in `docs/design/mark.svg`.
  - **Verified:** `cd web && npm test` → 112 files, 1173 tests passed; `npm run build` passed; `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` → 49/49 PASS; `tokens.test.ts` proves every `var(--…)` in `web/src` is defined. In a real browser the hub under a light system scheme had `data-theme="dark"`, body `rgb(27, 21, 16)` and theme-color `#1b1510` ×2; after "Switch mode", no `data-theme` and body `rgb(246, 236, 217)`.
  - **Screenshots** (`docs/design/p40/`): `signin-{light,dark}{,-reduced,-desktop}.png`, `modes-{light,dark}{,-reduced,-desktop}.png`, `header-alerts-{light,dark}-desktop.png`, `hub-forced-dark-under-light.png`.
  - **Review:** fresh whole-branch review. One Important finding fixed: the glow and alarm pulse were drawn outside the host and would be clipped by `.tile { overflow: hidden }`; they are now inset, with a test. Deferred minors (for P43): colour/box-shadow transitions on buttons, switch and mode cards (brief §5 says opacity/transform only); a parchment flash before `Layout` mounts when the hub loads on a light-system laptop (an inline `<head>` script would fix it); `<main id="main">` lacks `tabIndex={-1}` for the skip link; chips and `.action-flag` checkboxes still use `--accent`; no PNG favicon fallback for older Safari; the crit-text test misses fill/stroke/inline styles.
- 2026-11-22 (P51): no generated images for the UI. The design brief (`docs/design/brief.md` §1) rules out photos and stock imagery and has empty states use drawn SVG, so P51 made video media only (`assets/generated/`, for P19). Nothing to adopt here.
