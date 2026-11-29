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
- 2026-11-29: done. Spec `docs/superpowers/specs/2026-11-29-p79-fall-not-starved-design.md`, plan `docs/superpowers/plans/2026-11-29-p79-fall-not-starved.md` (owner picked approach A, native execution, one whole-branch review).
  - **What changed (`web/src/inference/router/`):** (1) fair queue: a camera whose matched questions are all held by cooldown (an event already open) loses its recent-match priority and its motion frames rank as heartbeats until its next real match; among equal rank the camera served longest ago goes first. (2) Cloud vision has its own lane: one check per camera, `VISION_CONCURRENCY` 4 at once, never the Nano slot; an answer that comes back after a mode change is dropped as `cleared`. (3) Timed still check: while a fall's still run is open, the router calls `pipeline.forceHeartbeat()` at run start + 30 s (in cloud vision no earlier than the camera's last frame + 10 s). Cloud spacing and daily caps unchanged.
  - **Tests:** `cd web && npx vitest run --exclude 'test/**'` 2284 passed + 1 expected fail (171 files); `tsc --noEmit` clean. The spec's scenario (busy fire camera with motion every 1 s, hallway heartbeats every 20 s, 4 s checks): on Nano every hallway frame waits at most one check (was 7-10 s with one dropped); in cloud vision 0 s.
  - **Hosted:** preview channel `p79` (live site untouched), fresh profile, no Nano: Person fallen at 38 s after consent while both fire cameras matched (P14: about 5 min). Evidence `docs/evidence/p79/README.md`. The App Check reCAPTCHA key got the preview domain for the check and is back to its three domains.
  - Session `11a12157-e01a-494a-a17e-2136d3c804af`.
