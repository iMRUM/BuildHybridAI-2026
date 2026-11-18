# P24 — Hub uploads event snapshots

Status lives in the index (`../README.md`), not here.

## Why

P10 built `uploadEventSnapshot` and the Storage rules, but nothing in the hub calls them. Real push alerts therefore show "No snapshot" on the phone. The caregiver can't see what the hub saw, which weakens both the fire story and the demo.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4 (the snapshot rule)
- `docs/superpowers/specs/2026-11-18-p10-push-alerts-and-alerts-view-design.md` (write order, Storage rules)
- `web/src/alerts/snapshots.ts` (`uploadEventSnapshot`, `shouldUploadSnapshot`)
- `web/src/inference/router/firebaseRouter.ts` (where events are created)
- `docs/queue/knowledge-log.md`: the 2026-11-18 P10 entry

## Decided

- **Write order:** first `createEvent`, then `uploadEventSnapshot(deps, hid, eventId, rule.actions, jpegBlob)`. The helper sets `snapshotPath` itself.
- **Image:** the snapshot is the frame that triggered the event, as a JPEG under 2 MiB.
- **Sound-only events:** the helper and the Storage rules both refuse them. The hub must not try to work around that.
- **Failures:** an upload failure never blocks or delays the alert; the push goes out without the image.

## Open question

Which frame is the "triggering" one for each path (on-device Nano, cloud confirmation, audio-only)? Where does the router keep it until the event id exists?

## Done when

- A real hub event from a rule with a push action shows its snapshot on the Pixel alert detail.
- A sound-only event (for example, the cat → bark rule) uploads nothing. Verify there is no Storage object and `snapshotPath` is null.
- An upload failure is logged and the event and push still go through (test).

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-18: Added during P10 (new work found). The item was added in P10's branch because that session could not write to the root checkout; it reaches master with P10's merge.
