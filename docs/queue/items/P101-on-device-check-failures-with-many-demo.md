# P101 — On-device check failures with many demo cameras

Status lives in the index (`../README.md`), not here.

## Why

In P38's hosted check with Gemini Nano and 7 demo cameras, "How it decided" listed 3 of 18 on-device checks as "Check failed" (Kitchen, North beach). Every rule still fired, but a judge who opens the details sees failures, and a failed check is a missed chance to catch an event on the laptop.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.3 (inference router)
- `docs/queue/items/P38-judge-path-tour-and-fresh-profile-check.md` (Log, 2026-11-29, "With Nano")
- `docs/evidence/p38/hosted-nano-2-all-fired-details.jpg`
- `web/src/inference/router/`

## Decided

Owner approved adding it (2026-11-29), from P38's close-out.

## Open question

Why do the checks fail: Nano session timeouts, too many concurrent prompts, image size, or something else? Fix it, or explain it in the details panel if it is expected under load?

## Done when

- The cause is found and recorded (with the error the router saw).
- With Nano and 7 demo cameras on the hosted hub, failed on-device checks are 0, or rare and explained in "How it decided", with the run logged.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added from P38's close-out, owner approved.
