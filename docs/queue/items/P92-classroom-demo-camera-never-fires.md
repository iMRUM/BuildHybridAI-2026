# P92 — Classroom demo camera never fires

Status lives in the index (`../README.md`), not here.

## Why

In P87's hosted checks, every demo card's rule fired except Classroom ("A person collapsed on the classroom floor"). Its tile showed "Nothing to report" and "last check failed". So the camera is being checked; it is not starved, which makes this different from P79. A judge who picks the Classroom card sees nothing happen.

## Sources

- `docs/evidence/p87/hosted.md` (all three runs)
- `docs/queue/items/P87-demo-camera-picker-3x3-scenario-grid-an.md` (Log, done entry)
- `web/src/demo/catalog.ts` (`demo-classroom`, rule group `classroom`)
- `docs/superpowers/specs/2026-11-29-p84-many-long-demo-clips-design.md` (Scenarios, quality gate)
- `tools/harness/README.md` (On-device mode)

## Decided

- Owner, 2026-11-29: first find out whether the clip or Nano is the cause. Watch the classroom clips, then run them through the harness on-device with the seeded rule text "a person collapsed on the classroom floor".
- If the clip is the problem: better classroom clips through P84's generator (the collapse early and clearly visible).
- If Nano is the problem: make the classroom rule cloud-confirmed, as the waves rule is.

## Open question

Clip or Nano? And what made a check fail ("last check failed")? The `[cloud-confirm]` console log does not cover on-device checks.

## Done when

- The cause is recorded in the Log, with the harness run saved under `docs/evidence/runs/`.
- On the hosted demo (fresh guest, Classroom selected), the Classroom rule fires within 2 minutes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added from P87's close-out, owner approved.
