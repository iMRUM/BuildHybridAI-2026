# P123 — P119 review minors

Status lives in the index (`../README.md`), not here.

## Why

P119's final review (2026-11-30) passed the outlined off switch but left four small points about the switch in edge states. None blocks the submission; the owner queued them as deferred.

## Sources

- `docs/queue/items/P119-switch-off-state-meets-3-1-contrast-impe.md` (Log, 2026-11-30)
- `web/src/styles.css` (`input.switch` and its `@media (forced-colors: active)` block), `web/src/ui/hub/rules/rules.css:35` (`.rule-row.off` opacity 0.7)
- `docs/design/contrast-pairs.json`, `web/src/ui/shell/switch.test.ts`, `web/src/ui/shell/contrast.test.ts`
- `docs/superpowers/plans/2026-11-30-p119-switch-off-contrast.md` (Task 1 Step 4)

## Decided

- Faded off rule row: the ring on the 0.7-faded card is 3.35:1 light (passes, thin margin) and the knob 2.57:1. Either add light and dark pairs at the 0.7 mix, or keep the switch out of the row's fade.
- Forced colours: `forced-color-adjust: none` keeps the focus outline amber; add `outline-color: Highlight` (or `CanvasText`) for `input.switch:focus-visible` inside that block.
- Forced colours: a disabled switch fades by opacity only; draw it in `GrayText`.
- Plan Task 1 Step 4 still says to transition `background-color`; P119's ruling dropped it (P43 allows opacity and transform only). Correct the line.

## Open question

For the faded row: a pair at the 0.7 mix, or exempt the switch from the fade?

## Done when

- Each of the four is fixed, or dropped with the reason in this Log.
- `cd web && npm test` passes.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added from P119's final review (owner: queue it, deferred).
