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
