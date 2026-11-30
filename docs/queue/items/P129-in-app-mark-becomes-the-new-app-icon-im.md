# P129 — In-app mark becomes the new app icon (Impeccable)

Status lives in the index (`../README.md`), not here.

## Why

The owner (2026-11-30), after P128 shipped: "all icons are the same, only the favicon changed. use impeccable and update the app icon everywhere." P128 changed the home-screen, maskable, touch, push and tab icons but kept the lantern `Mark` (Settled: "the name and mark stay"). The header, sign-in, join and camera night-light screens still show the lantern. The owner now replaces the mark itself with the new icon (Settled amended).

## Sources

- `web/src/ui/shell/Mark.tsx` (used by `Layout.tsx` header, `auth/SignIn.tsx`, `ui/household/JoinScreen.tsx`, `ui/node/NodeScreen.tsx` night mark)
- `web/src/ui/node/NodeEmptyArt.tsx` (phone outline with the lantern inside)
- `web/public/favicon.svg` (P128's simplified phone-and-arcs drawing), `assets/generated/P128/appIcon.png`
- `docs/design/mark.svg`, `mark-mono.svg`, `mark-512.png`, `mark-sizes.png`; `PRODUCT.md` "Brand Commitments" (Mark line)
- `web/src/ui/shell/contrast.test.ts`, `tokens.test.ts`
- The Impeccable design skill (`impeccable:impeccable`)

## Decided

- The in-app mark is the phone camera under two signal arcs, drawn as SVG in the P128 favicon's geometry: phone outline in `--accent-line`, arcs in `--flame`, so it reads in both themes.
- Every in-app use of `Mark` changes with it; `NodeEmptyArt`'s lantern-in-phone becomes the arcs. Scene illustrations that merely contain a lantern (empty-state line art, pictures) are not the mark and stay.
- `docs/design/mark*.svg/png` and `PRODUCT.md` describe the new mark.
- Use Impeccable (polish) on the mark in place.

## Open question

None beyond Impeccable's findings.

## Done when

- No screen shows the lantern as the brand mark; header, sign-in, join and camera night light show the new mark, checked in Chrome on the hosted app in both themes.
- The design docs and PRODUCT.md name the new mark.
- The `web/` tests pass.

## Log

Append-only, newest last.

- 2026-11-30: added via owner request after P128 (Settled "mark stays" amended by the owner).
- 2026-11-30: Built (session 6263c478). The owner's request was clear, so no separate spec.
  - **Mark:** `web/src/ui/shell/Mark.tsx` now draws the phone camera under two signal arcs in the favicon's geometry: phone and lens in `--accent-line`, arcs in `--flame`, with `data-mark="phone-arcs"`. Every in-app use changes with it: the header (`Layout`), `SignIn`, `JoinScreen` (×3) and the camera night light (`NodeScreen`). `NodeEmptyArt`'s lantern-in-phone is now a lens with arcs. Scene line art and pictures that show a lantern are not the mark, so they stay.
  - **Impeccable polish:** at 32–40 px the camera dot touched the phone's left edge and read as a notch. It is now a centred lens (`cx 16, cy 18.9, r 1.4`) in the mark, `favicon.svg` (`favicon-32.png` re-rendered) and the docs SVGs. Checked in Chrome on `/signin` in dark and light.
  - **Docs:** `docs/design/mark.svg`, `mark-mono.svg`, `mark-512.png`, `mark-sizes.png` are redrawn. `brief.md` §4 and the PRODUCT.md Brand Commitments name the new mark. README Settled is amended.
  - **Tests:** new `web/src/ui/shell/Mark.test.tsx` (4). `cd web && npm test` → 192 files, 2850 passed + 1 expected fail; `npm run build` ok.
- 2026-11-30: Hosted check passed. Hosting deployed from master `e299cf1`. On https://hearthguard-2026.web.app/signin, in dark and light (Playwright Chrome), the page shows one `svg[data-mark="phone-arcs"]` and no lantern-flame path.
