# P127 — P112 review minors

Status lives in the index (`../README.md`), not here.

## Why

P112's final review and its Impeccable `harden` pass (2026-11-30) left five small points in the cooldown chooser and the rule writer. None breaks the main path; the owner asked to queue them (low priority).

## Sources

- `docs/queue/items/P112-p105-review-minors.md` (Log, 2026-11-30, deferred minors)
- `docs/superpowers/specs/2026-11-30-p112-p105-review-minors-design.md` (item 4 wording)
- `web/src/ui/hub/rules/writeRule.ts` (`EVERY_COOLDOWN`), `web/src/ui/hub/rules/CooldownChooser.tsx`, `web/src/rules/duration.ts` (`PLAIN_DECIMAL`), `web/src/styles.css` (`.field-error:empty`)

## Decided

Owner approved adding it (2026-11-30). Low priority. Handle the five:

1. "every half-hour" (hyphenated) falls back to Default: accept `half[\s-]+(?:an\s+)?hour`.
2. `.field-error:empty { position: absolute }` is global: scope it to `.cooldown-chooser`.
3. The Custom amount box is not linked to the "How long before this rule can fire again" hint: add it to the box's `aria-describedby` (with the error id while an error shows).

## Open question

4. Accept comma decimals ("1,5") and non-Latin digits in the cooldown amount, or keep plain decimals with the "Enter a number of …" message (the UI is English only)?
5. A writer-driven Custom → Default (a later draft with no stated cooldown) no longer remembers the drafted Custom: correct P112's spec wording ("Behaviour is unchanged"), or restore the memory without a render-time write?

## Done when

- Items 1-3 each have a test that failed first and now passes; items 4-5 are decided with the owner and, if changed, tested.
- `cd web && npm test` passes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added via /superbrainstorming extend, from P112's final review (owner asked to queue it).
