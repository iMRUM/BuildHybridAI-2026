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
- 2026-11-23: **done** (session `5f61a52d-d11f-4e5d-918b-9803e1ca6366`, `/pick --turbo`; resume with `claude --resume 5f61a52d-d11f-4e5d-918b-9803e1ca6366`). Spec `docs/superpowers/specs/2026-11-22-p43-design-audit-and-polish-design.md`, plan `docs/superpowers/plans/2026-11-22-p43-design-audit-and-polish.md`. Owner: fix everything; use the quota (on the Pi) for tasks and assets.
  - **Audit and critique:** every finding, with status and reason, is in `docs/design/p43/findings.md`: 23 carried minors (P40–P42; all fixed but one already fixed by P66), 15 `web-design-guidelines` findings (8 fixed, 7 rejected with reasons), hand critique H1–H10 (5 fixed), Gemini critique on the quota (`gemini-3.8-flash`, `tools/mediagen/critique.py` on the Pi): pass 1 on 20 screenshots, 96 findings, 35 fixed / 61 rejected; pass 2 on the hub and phone alert, 38 findings, 4 fixed / 34 rejected. Screenshots `docs/design/p43/before/`, `after/` (`docs/design/p43/shoot.mjs`).
  - **Notable fixes:** alarm tile keeps the open alert's red verdict; hub dark before first paint (inline `<head>` script); Household Remove/Revoke wait 8 s with Undo (commit at once on hide/close); live household listener for every screen (lost access re-resolves); rules editor asks before discarding unsaved changes (inline, no `confirm()`); field names/autocomplete/types; Intl times; sentence-case severity; no emoji speaker icon; phone header 44 px targets; quiet solid empty cards; feed attention bars follow rounded corners; countdown stops its 1 s ticker while sending but follows the screen clock.
  - **Generated assets (quota, on the Pi; owner picked):** `assets/generated/P43/` with `LICENSES.md`: three SVG line-art empty states (alerts, events, join), two painted illustrations (first screen, empty hub), two UI sounds ("Seen it", phone joined). Brief §1 amended (2026-11-22). `tools/mediagen` gained `svg`, `image`, `sound` kinds, `keep.py --item`, `critique.py`, `pi.sh critique|critique-fetch`; Gemini text models answer on the quota only via the global endpoint (`gemini-2.5-pro` 404s there).
  - **Contrast (WCAG AA), `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` → 57 PASS / 0 FAIL.** Light: fg/bg 13.71, muted/bg 5.76, crit-fg/crit 5.59, crit-text/bg 6.08, accent-line line art on card 4.84 (UI), switch track 4.30 (UI). Dark: fg/bg 14.79, muted/bg 7.65, crit-fg/crit 5.59, crit-text on card 7.26, warn on card 10.04, accent-line line art on card 8.19 (UI). The hub is dark only (owner, P39).
  - **Verified:** `cd web && npm test` → 142 files, 1701 passed + 1 expected fail; `npm run build` ok; `python3 -m unittest discover -s tools/mediagen -p 'test_*.py'` → 33 OK. Hosting deployed to `hearthguard-2026` (live bundle `index-BwRcJjRj.js` = local build; art, sounds, PNG favicon 200; no console errors on `/signin`).
  - **Final review** (fresh reviewer): no Critical; two Important fixed test-first (permission-denied ends the household listener; stuck "Sending…" froze). Deferred minors: `svg_problems` could also ban `<set>`/`<animate>`/`<style>`/external `url(`; the tile override has no age window (an old unacknowledged critical keeps a tile red after the 10 min alarm bar); the escalation box hides while a changed backup list reloads; a Remove/Revoke committed on unmount fails silently; focus falls to body after Remove/Revoke; the rules editor reads a remote edit of the same rule as unsaved changes.

