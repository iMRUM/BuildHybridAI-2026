# P89 — Logo goes to this device's home screen

Status lives in the index (`../README.md`), not here.

## Why

The owner (2026-11-29): the Hearthguard logo at the left of the header always links to `/`, the first "Hub / Camera / Alerts" picker. It should take the device back to its own home screen: the hub index on the hub laptop, the camera screen on a camera phone, the alerts list on an alert phone.

## Sources

- `web/src/ui/shell/Layout.tsx` (the `.brand` link to `/`), `web/src/ui/shell/ModePicker.tsx`, `web/src/modes.ts` (`MODES`, `getLastMode` / `setLastMode`, key `hearthguard.lastMode`), `web/src/App.tsx` (routes), and their tests
- The Impeccable design skill (`impeccable:impeccable`)

## Decided

- The logo's target follows the device's role: the current screen's mode first, then the saved last mode; with neither, `/` (the picker). The picker stays reachable from the header menu.
- Use the Impeccable skill for the change (owner, 2026-11-29): run it on the header's navigation (logo, menu, how a device reaches the picker) and apply what fits.

## Open question

What does the logo do on the picker itself, and on role-less screens (`/household`, `/join`, alert details)? Which Impeccable findings fit before the deadline?

## Done when

- The logo goes to `/hub` on a hub device, `/node` on a camera, `/alerts` on an alert phone, and `/` when no mode is saved; tests cover each case.
- The Impeccable pass is written down, and each finding is applied or turned down with a reason.
- The `web/` tests pass, and the logo has been checked in Chrome on the hosted app.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added via /add from an owner request.
- 2026-11-29: Built (session da64bb18, `/pick --turbo`).
  - **Spec:** `docs/superpowers/specs/2026-11-29-p89-logo-home-design.md` (it includes the Impeccable findings, each applied or turned down).
  - **Plan:** `docs/superpowers/plans/2026-11-29-p89-logo-home.md`.
  - **Logo target:** `modeForPath` + `homePath` in `web/src/modes.ts` send the logo to the current screen's role, then the saved role, then `/`.
  - **Saving the role:** a device with no role yet takes the role of the first exact role screen it opens. Alert details and later visits never change a saved role, so a hub laptop that follows a push stays the hub. Path matching ignores case.
  - **Impeccable critique** (two independent reviewers, 21/36). The owner went with the recommendation: findings 1, 2, 3 and 5 applied.
    - The menu now has an "Account" group ("Signed in as …", Household, Sign out) and a "This device" group naming the role, with "Change what this device is" and, on the hub, "Stops watching on this laptop".
    - Groups are announced by screen readers.
    - A tap opens the menu with focus on the list, and items are out of the Tab order (the ARIA menu pattern).
    - Finding 4 (the hub header scrolls sideways at 390px, `hub.css`) was sent to the queue.
  - **Final whole-branch review** (fresh reviewer): I1 (the role re-saved after following a push to `/alerts`) and M1 (case) were fixed with RED→GREEN tests. Deferred minors: M2 (a screen-reader tap may focus the list rather than item 1) and M5 (text rows inside `role="menu"`).
  - **Tests:** `cd web && npm test` gives 175 files, 2329 passed plus 1 expected fail; `npx tsc --noEmit` is clean.
  - **Hosted Chrome check:** pending until after landing on master (Hosting deploys only from master).
- 2026-11-29: Landed on master (fast-forward to `3b5de5f`).
  - **Deploy:** Hosting deployed from master; hosted check in a fresh Chrome profile (Playwright) on https://hearthguard-2026.web.app.
  - **`/demo/cameras`:** the guest demo saved hub, and the logo went to `/hub`.
  - **`/alerts`:** the logo went to `/alerts`, the saved role stayed hub, and the menu's This device row said Hub.
  - **`/hub`:** the logo went to `/hub`. A click opened the menu with focus on the list; "Change what this device is" was described by "Stops watching on this laptop".
  - **Menu render:** Account, then This device, then Settings, with even spacing between the groups. The console showed 0 errors.
  - **Done when** is met.
