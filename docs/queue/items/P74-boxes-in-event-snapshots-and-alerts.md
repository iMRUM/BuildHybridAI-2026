# P74 — Boxes in event snapshots and alerts

Status lives in the index (`../README.md`), not here.

## Why

P72 draws Gemini's boxes on the hub only. The phone that gets the alert, and the alerts view, show the snapshot with no boxes. So the person who has to act sees less than the hub did: they don't see where the flame is, or who is in the room. Keeping the boxes with the event would carry the same evidence to the alert.

## Sources

- `docs/superpowers/specs/2026-11-23-p72-bounding-box-overlay-design.md`: Non-goals ("boxes in event snapshots, alerts or Firestore … a follow-up item can add them"), and the box model.
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.3 (inference router) and §10.5 (evidence and the judge's path).
- `web/src/inference/cloud/boxes.ts` (`Box`, 0..1000 `box_2d`), `web/src/inference/router/router.ts` (`confirm`, `write`, `snap`), `web/src/ui/alerts`, `firestore.rules`.
- `docs/queue/knowledge-log.md`: the P72 and P24 entries.

## Decided

- Owner, 2026-11-23: queue it as a follow-up to P72.
- Boxes still come only from cloud calls that already run. No extra calls, and Nano never draws boxes (P72 spike).

## Open question

- Do boxes travel always, or only when the hub tile's toggle is on? Making them always travel would change the off path P72 kept byte-for-byte.
- Where are boxes stored: on the event doc's cloud verdict (needs a `firestore.rules` change), or alongside the snapshot?
- Do the frame the boxes belong to (the newest confirm frame) and the uploaded snapshot frame match?

## Done when

- A confirmed fire event's alert, on the phone and in the alerts view, shows its snapshot with the cloud's labelled boxes lined up.
- Rules tests cover the new field.
- No extra cloud calls, shown by a router test.
- Deployed to `hearthguard-2026` and seen on the Pixel.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
