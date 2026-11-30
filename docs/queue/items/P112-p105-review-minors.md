# P112 — P105 review minors

Status lives in the index (`../README.md`), not here.

## Why

P105's final review left five minor findings in the cooldown chooser and the rule writer. None breaks the main path (Default follows the alert type, Custom saves the right seconds, a stated cooldown lands as Custom). Each one is a small rough edge for a screen-reader user, an odd input, or a phrasing the writer misreads.

## Sources

- `docs/superpowers/specs/2026-11-30-p105-cooldown-chooser-design.md`
- `docs/queue/items/P105-cooldown-chooser-in-the-new-rule-advanc.md` (Log, "Final review")
- `web/src/ui/hub/rules/CooldownChooser.tsx`, `web/src/rules/duration.ts`, `web/src/ui/hub/rules/writeRule.ts`

## Decided

Owner approved adding it (2026-11-30). Low priority. Handle the five:

1. The cooldown error under Custom has no live region, so it is not announced while typing (it is read on the next focus through `aria-describedby`).
2. `toSeconds` accepts `"1e3"` and `"0x10"` (via `Number()`); accept plain decimals only.
3. `STATED_COOLDOWN` in `writeRule.ts` misses "every hour" and "every half hour"; with the model's 30 those now fall back to the alert type's default instead of the stated value.
4. `CooldownChooser` writes its last-custom ref during render (idempotent); move that memory into the change handlers or `CustomEditor` state.
5. A rule saved before P105 that sits exactly at its type's default (Critical 60 s, Warning 300 s, Info 1800 s) opens on Default and then follows Severity.

## Open question

Item 5: keep it (visible in the form, the spec allows it), or open such rules on Custom so a saved cooldown never moves without the user choosing it?

## Done when

- Items 1-4 each have a test that failed first and now passes; item 5 is decided with the owner and, if changed, tested.
- `cd web && npm test` passes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added via /superbrainstorming extend, from P105's final review (owner asked to queue it).
