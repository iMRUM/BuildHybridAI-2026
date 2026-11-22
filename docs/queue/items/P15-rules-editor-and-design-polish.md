# P15 — Rules editor and design polish

Status lives in the index (`../README.md`), not here.

## Why

Design is a quarter of the score: "a complete, coherent product experience, not just a technical proof of concept".

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (rules)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.5 (modes)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1 (judging)

## Decided

- Built-ins can be toggled and edited (sources, actions) but not deleted; a custom rule is one sentence plus actions and sources.

## Open question

What is the visual system? How does the custom-rule editor flow (including a test-on-current-frame preview)?

## Done when

- A rules editor covers built-in toggles and custom-rule create, edit and delete, with action and source pickers.
- The visual language is consistent across hub, node and alerts modes; the mobile layouts of node and alerts are checked on the Pixel.
- Empty, loading and error states exist for every screen.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

### 2026-11-21: done

- **Spec:** `docs/superpowers/specs/2026-11-20-p15-rules-editor-and-design-polish-design.md`. **Plan:** `docs/superpowers/plans/2026-11-20-p15-rules-editor-and-design-polish.md` (tasks 1–10).
- **What changed:**
  - Shared visual system (tokens, light and dark) and `Loading` / `Empty` / `ErrorState` used on every screen.
  - Rules drawer on the hub: built-in toggles and editors (sources, actions, reset), custom rule create/edit/delete, source and action pickers, and "Test on a camera" with on-device Nano.
  - Branded shell, mode picker and sign-in; consistent hub, node, alerts, household and join screens; household minors fixed (revoked invite link, delay re-sync, stale errors).
- **Pixel 7a check (2026-11-21, wireless adb + CDP, phone Chrome at a 411 px viewport, light and dark):**
  - Checked sign-in, mode picker, node (unpaired, paired, camera running, "Can't reach the hub"), alerts list, alert detail with snapshot, acked state and household. No horizontal overflow.
  - Fixed in `491d2dc`: the phone header (a household error ran off-screen; the controls wrapped unevenly), alert rows (fixed structure), alert detail (severity header, even spacing, stacked full-width ack buttons), the node "different account" state (now `ErrorState`), and the household title (now `h1`).
  - Not seen on the device: the node "Live" pill. The phone and the laptop hub had no network path against the emulators (the Android LAN path is P28). The header error row was rendered by setting its error class in the DOM, not by a real outage.
  - Nano "Test now": not run, because the test browser had no Nano. The preview is covered by the `useRuleTest` unit tests.
- **Verified:** `cd web && npm test` 995/995, `npm run build` OK, `npm run test:rules` 151/151.
- **Session:** `claude --resume 14044297-cb7c-4aac-9f9a-0bbe878ce589` (this check); the build session was `331ad272-fa20-4e9f-a8fa-2d60b6e42a0a`.
