# P38 — Judge-path tour and fresh-profile check

Status lives in the index (`../README.md`), not here.

## Why

A judge spends a few minutes on the hosted URL. If the first minute is confusing, or something breaks without Nano, Design and Stage One suffer.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §10.5 (judge path)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §2 item 5 (Try the demo)
- `docs/queue/items/P14-try-the-demo-household.md`

## Decided

- The tour runs only in the demo household and can be skipped.

## Open question

How many tour steps, and what does each point at (cameras, the hybrid counter, an alert, the rules drawer, the digest)?

## Done when

- On a fresh Chrome profile on `hearthguard-2026.web.app`, "Try the demo" plus the tour reaches every rule firing with no console errors, both with Nano and without it (logged with screenshots).
- The checklist and results are in this Log, and any bugs found are fixed or queued.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` after a review of the Devpost site (spec §10).
- 2026-11-29: Spec approved by owner: docs/superpowers/specs/2026-11-29-p38-judge-path-checklist-design.md
