# P78 — UX/UI review, one screen at a time (close all issues before the demo)

Status lives in the index (`../README.md`), not here.

## Why

P43 audited the UI against checklists and an AI critique, but the owner has not yet walked every screen and decided, screen by screen, what it should look like. This is that walkthrough, and the last item that closes UX/UI issues before P19 films the video and P20 submits. After it, the look is frozen.

## Sources

- `docs/design/brief.md` (P39), `docs/design/p43/findings.md` (what P43 fixed or rejected, so it is not re-proposed blindly)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1 (Design), §8
- `web/src/App.tsx` (route table), `web/src/ui/`, `web/src/styles.css`
- `docs/design/p43/shoot.mjs` (screenshot script to reuse), `scripts/contrast-check.mjs`

## Decided

- Owner (2026-11-28): show each screen in the app and ask how it should change, with suggested design alternatives and improvements for each.
- Per screen: screenshot it (hub at desktop size, phone screens at Pixel 7a size), show it with 2–3 concrete alternatives or improvements (mocked where useful), and the owner picks keep / change / an option. Then build the agreed changes.
- Screens: sign-in; mode picker; hub (tiles and badges, timeline and decisions table, Add source panel, rules editor and rule writer, digest and Ask, pair-phone QR); phone camera node; alerts list; alert detail and push card; join; household; the "Try the demo" entry if P14 has merged by then (otherwise P38 covers it). Debug routes are out of scope.
- No `hosted:firebase` in touches, so it can run beside P14; the hosted deploy happens in P38.
- Standing constraints still bind: English UI, no unlicensed media or fonts, the hub keeps monitoring (no route change away from `/hub`, no `alert()`/`confirm()`), meaning colours teal = on-device, blue = cloud.

## Open question

Which screens get a redesign and which only polish? Decided by the owner per screen.

## Done when

- Every screen listed above has been shown to the owner, and the decision is logged in `docs/design/p78/decisions.md` with before and after screenshots.
- Every agreed change is built; anything the owner chose to skip is logged with a reason.
- `cd web && npm test` and `npm run build` pass.
- `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` still reports 0 FAIL.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-28: added by `/add`. Owner confirmed the draft and made it a dep of P19 so the video is filmed on the final look.
- 2026-11-28: done (session 629b9f84-6fa5-4bc1-9963-605cdb035b5a). Owner walked all 11 screens in the visual companion and picked per screen (`docs/design/p78/decisions.md`, with before/after shots in `docs/design/p78/before/` and `after/`, taken by `docs/design/p78/shoot.mjs`). Built: always-dark painted sign-in, mode picker (device-aware) and join; one-row header with account menu; hub controls in the header with a Sound menu; hybrid numbers behind ⓘ on Events with a plain-words decisions table; tiles with ⋯ and an alarm band; Add a camera kind-first with a tidier pairing step; rules as one list plus a rules collection, writer-first custom rules, sounds only in the rule editor; digest/Ask bubbles that say where Gemini ran; full-screen phone camera with a night light; alerts "Needs you" first; alert detail with answers at the thumb; household ⋯ menus, invite with Copy link, escalation choices. Final whole-branch review (fresh reviewer) found 1 critical + 4 important, all fixed with failing-first tests. Verified: `cd web && npm test` → 153 files, 2050 passed, 1 expected fail; `npm run build` ok; `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` → 67 PASS / 0 FAIL. Not shot (need Google or a paired phone): pairing step, live camera/night light, signed-in household. Spec `docs/superpowers/specs/2026-11-28-p78-ux-ui-review-design.md`; plan `docs/superpowers/plans/2026-11-28-p78-ux-ui-review.md`.
