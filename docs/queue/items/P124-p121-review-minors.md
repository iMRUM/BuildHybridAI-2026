# P124 — P121 review minors

Status lives in the index (`../README.md`), not here.

## Why

P121's final review (2026-11-30) passed the any-place rule writer prompt but left two small points. None blocks the submission; the owner queued them as deferred.

## Sources

- `docs/queue/items/P121-rule-writer-understands-places-beyond-h.md` (Log, 2026-11-30)
- `tools/texteval/cases/rules.json` (r48 "tell me if it rains in Paris", home `default`), `tools/texteval/cases/homes.json` (`outdoor`)
- `web/src/ui/hub/rules/writeRule.ts:83` (comment "every room in the home"), `web/src/ui/hub/rules/writeRule.test.ts:95` (test title)

## Decided

- Add a copy of r48 on the `outdoor` household (`ok: false`): outdoor wording is where Nano once accepted it (96/110 run in P121's Log).
- Reword the comment and the test title to "every place". No behaviour change.

## Open question

None.

## Done when

- The new case passes on the cloud model (and on Nano when the owner's Chrome is connected).
- The wording is changed.
- `cd web && npm test` and `npm run test:texteval` pass.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added from P121's final review (owner: queue as deferred).
