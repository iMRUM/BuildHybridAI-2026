# P58 — Clear messages at the cloud cap and when paused

Status lives in the index (`../README.md`), not here.

## Why

P50 added a daily cloud cap for every cloud call and a Remote Config kill switch (`cloud_enabled`). Two messages mislead: at the cap, camera tiles say "Cloud didn't answer" instead of naming the limit; and when the owner switches the cloud off, `CapReachedError` says "Daily cloud limit reached… Try again tomorrow", which is wrong for a pause.

## Sources

- `docs/evidence/cost.md` (P50): "The cap stops a forgotten tab"
- `web/src/inference/router/cap.ts` (`CapReachedError`, `capLimits`)
- `web/src/inference/router/router.ts` (vision `capped` outcome, audio `skipped` "daily cloud cap")
- `web/src/ui/hub` (tile status text)
- `web/src/inference/text/assistant.ts`, `web/src/ui/hub/digest/DigestCard.tsx`, `web/src/ui/hub/rules/writeRule.ts`

## Decided

- Owner, 2026-11-22: queued from P50's final review.

## Open question

What exactly should a tile and the text assistants say in each case (cap reached vs cloud paused by the owner), and should the hub show one banner instead of per-tile text?

## Done when

- At the daily cap, tiles name the limit (not "Cloud didn't answer"); tested.
- With `cloud_enabled=false`, Ask, the digest, the rule writer and the tiles say cloud AI is paused, not "try again tomorrow"; tested.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` from P50's final review.
