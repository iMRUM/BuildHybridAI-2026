# P50 — Judge-session cost model and caps

Status lives in the index (`../README.md`), not here.

## Why

After Monday, every judge's click on `hearthguard-2026.web.app` is billed, until 2026-12-16. Measured cost per judge session and per household day sets caps that never block a judge but stop runaway spend.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 (cost), §5.3 (caps), §10.5
- `docs/firebase.md` "Quota project"
- `web/src/inference/router/cap.ts`
- `tools/harness/src/pricing.ts`

## Decided

- Owner, 2026-11-21: approved.
- Quota project `fbailogic26vrt-3058` is free only until Mon 2026-11-23 23:59 PT; nothing may run on it after that (billed). The judged app stays on `hearthguard-2026`.
- Measurement uses a quota build (`build:quota`, hosting only; never functions on the quota).
- Code in `web/src/inference/router` changes only after P34 releases it; until then cap changes are recommendations.

## Open question

What is a realistic judge session (which clips, how long, which assistants), and what does it cost in calls and tokens, with and without Nano?

## Done when

- $ per judge session (with and without Nano) and $ per household per day measured on the quota build, logged here and in `docs/evidence/`.
- The owner accepts a per-household cap and budget alert; they are set on `hearthguard-2026` and checked.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` (quota push: more eval cases, best results at the lowest price, before the quota ends Mon 2026-11-23 23:59 PT).
