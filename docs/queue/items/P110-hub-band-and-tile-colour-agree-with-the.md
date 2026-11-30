# P110 — Hub band and tile colour agree with the card on a pending alarm

Status lives in the index (`../README.md`), not here.

## Why

P103's final review (2026-11-30) found one more place where the hub disagrees with itself. The camera card's badge and verdict line now share `leadEvent` (P103): a pending critical event reads "Checking in the cloud…". The hub band and tile colour (`hubStatus`, `tileAlert`, `alarmFor` in `web/src/ui/hub/hubState.ts`) count that same pending event as an alarm: a red tile and "Answer it on the Kitchen tile". So the band asks for an answer while the card says the cloud is still checking. The owner asked to queue it.

## Sources

- `web/src/ui/hub/hubState.ts` (`alarmFor`, `tileAlert`, `hubStatus`) and `hubState.test.ts`
- `web/src/ui/hub/verdict.ts` (`leadEvent`, `isPendingCheck`, `isOpenAlert`)
- `web/src/ui/hub/HubScreen.tsx` (where the band, tile colour and answer buttons use `alarmFor`)
- P103's spec `docs/superpowers/specs/2026-11-30-p103-shared-card-lead-design.md`, its Log and knowledge-log entry; P43 for why critical alarms lead; P100 for the A-key answer path

## Decided

- Band, tile colour, answer buttons and card must agree (the P91 anti-goal, extended by P103).
- P103 made `leadEvent`'s first step the same event `alarmFor` returns, so the card names the alarm the answer buttons answer. Keep that link.

## Open question

1. Should a pending critical event be answerable at all (the router may still push and sound the siren while the cloud checks), so the band is right and the card should say more than "Checking"? Or should the band and the red tile wait until the event is confirmed?
2. Product question carried over from P103: an open *warning* now stays on the card until it is answered, but the hub has no answer button for warnings, and `tileAlert` stops colouring the tile after 10 minutes (`ALERT_WINDOW_MS`). Should warnings get an answer path on the hub, or should the card drop them after the same window?

## Done when

- For a pending critical event, the band, the tile colour, the answer buttons and the card all tell one story, with a test for each surface.
- The owner's answer to question 2 is in this Log, and implemented if it changes behaviour.
- `cd web && npm test` passes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added via /superbrainstorming extend, from P103's final review (owner asked to queue it).
- 2026-11-30: done (session `4eec70e2-9940-419f-a63e-0d69a158c3a6`, /pick --turbo). Spec `docs/superpowers/specs/2026-11-30-p110-pending-alarm-agrees-design.md`, plan `docs/superpowers/plans/2026-11-30-p110-pending-alarm-agrees.md`.
  - **Owner's answers.** Q1: a pending critical is amber "Checking", not an alarm. The code proved nobody had been alerted yet: `notify.ts` pushes and `escalate.ts` escalates only `confirmed` events, and the router fires the siren only after confirm or fail-open. Q2: an open warning leaves the card after `ALERT_WINDOW_MS` (10 min), the same window the tile uses. No hub answer path for warnings.
  - **What changed.** `verdict.ts` holds the shared predicates `isAlarm`, `isCheckingAlarm`, `ALERT_WINDOW_MS` and `CHECK_STALE_MS`. `alarmFor` (the answer buttons), `tileAlert`, `hubStatus`, `leadEvent`/`tileVerdict` and the card badge all use them.
    - A pending critical shows amber on the tile and the card ("Checking in the cloud…"), and the band reads "Unattended fire in the Kitchen?" / "Started just now. Checking in the cloud before alerting your phones." There are no answer buttons.
    - A confirmed alarm leads over a newer pending critical on the same camera.
    - After 2 min (`CHECK_STALE_MS`), a pending critical fails open to a normal answerable alarm. This came from the final review: an orphaned pending event, left by a hub tab closed mid-check, would otherwise stay "Checking" for good.
  - **Tests.** `cd web && npm test`: 185 files, 2718 passed, 1 expected fail. `npx tsc --noEmit -p web`: clean. New tests cover every surface: `hubState.test.ts` (alarmFor, tileAlert, band), `verdict.test.ts` (card), `badges.test.ts` (badge), `HubScreen.test.tsx` (no "Seen it" and no alarm band while pending).
  - **Rulings.**
    - `alarmFor`'s change moved into Task 1, because the P103 link test needs both sides.
    - Badge fixtures that used a 150-min-old warning as fresh now use a recent time.
    - Band copy after Impeccable clarify is "<rule> in <room>?" instead of the draft "Checking a possible <rule>…": custom rule names cannot be safely lowercased, and the new copy reuses the card's words.
    - `CHECK_STALE_MS` is 2 min.
  - **Final review.** A fresh Opus reviewer found 1 Important issue (the orphaned pending check), now fixed red→green.
  - **Deferred minors.**
    - On a disconnected hub (no router decisions), the line can show a warning older than 10 min while the badge says Connecting.
    - Several pending criticals show as one in the band.
    - A pending critical camera is no longer sorted first or held awake (intended).
