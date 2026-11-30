# P122 — P114 review minors

Status lives in the index (`../README.md`), not here.

## Why

P114's final review left six small copy issues where the app still assumes a home. None blocks the submission; the owner deferred them.

## Sources

- `docs/queue/items/P114-reposition-for-any-place-you-care-about.md` (Log, 2026-11-30), `docs/design/p114-copy.md`
- `web/src/ui/hub/StatusStrip.tsx:41`, `web/src/ui/hub/AddSourcePanel.tsx:173`, `web/src/ui/hub/hubState.ts:58`, `web/src/ui/node/NodeScreen.tsx:106`, `web/src/ui/hub/PairPhoneQr.tsx:62`, `web/src/ui/alerts/Countdown.tsx:105`, `README.md` (Try it)

## Decided

- StatusStrip `aria-label="Home status"` → "Hub status".
- AddSourcePanel's "Room" label → "Place" (the code name `room` stays).
- hubState "and N more rooms" → "and N more".
- "facing the room" (NodeScreen, PairPhoneQr) → wording for any place.
- Countdown's "Add one" link: hide it for a demo guest.
- README "deleted after 24 h" → "deleted after a day or so" (the sweep runs daily on guests older than 24 h).

## Open question

Wording for "facing the room" (e.g. "pointed at what it should watch").

## Done when

- Each of the six is changed, with tests updated, through Impeccable `clarify`.
- `cd web && npm test` passes; deployed from master.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added from P114's final review (owner: deferred).
