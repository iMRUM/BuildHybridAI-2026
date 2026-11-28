# P79 — Fall is not starved by a busy fire camera

Status lives in the index (`../README.md`), not here.

## Why

On the hosted demo (P14 fresh-profile check, 2026-11-28) unattended fire, cat and baby crying fire within a minute, but person fallen takes about 5 minutes: the fire camera's repeated matches take priority in the check queue, and the fall rule needs about 30 s of unbroken checks. A judge watching the demo, or the demo video, waits too long or never sees the fall.

## Sources

- `docs/queue/items/P14-try-the-demo-household.md` (Log, 2026-11-28 new work)
- `docs/queue/knowledge-log.md` (grep P14)
- `web/src/inference/router/` (check queue and priority)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5

## Decided

Owner approved adding it (2026-11-28). Judge-facing; do before P19 and P38.

## Open question

How should the check queue share frames between cameras so a camera that keeps matching an open (already alerted) event does not starve other cameras' rules?

## Done when

- On the hosted demo (fresh profile, no Nano, cloud checks on), person fallen fires within 90 s of the consent click while the fire camera is matching.
- A router test shows a busy camera with an open event does not delay another camera's checks beyond its normal spacing.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-28: added from P14's new work, owner approved.
