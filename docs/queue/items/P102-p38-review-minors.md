# P102 — P38 review minors

Status lives in the index (`../README.md`), not here.

## Why

P38's final whole-branch review left five minor findings in the demo hub's "What to watch" checklist, deferred to land before the deadline. Each is small, but a judge can hit them.

## Sources

- `docs/superpowers/specs/2026-11-29-p38-judge-path-checklist-design.md`
- `docs/queue/items/P38-judge-path-tour-and-fresh-profile-check.md` (Log, "Final review")
- `web/src/demo/DemoChecklist.tsx`, `web/src/demo/checklist.ts`, `web/src/demo/demo.css`

## Decided

Owner approved adding it (2026-11-29). Fix the five:

1. Before the hub's router is ready, row 1 says "Start the cloud checks" with no button (`HubRouter.Consent` renders null).
2. Clicking rows again within 2 s cuts the camera highlight short: the earlier `setTimeout` removes the outline (no timer is cleared).
3. "All rules fired" is a `role="status"` paragraph inserted with its text, so screen readers may not announce it; keep the live region mounted and change its text.
4. When done, the card keeps every row and adds Hide; the spec said it collapses.
5. "No clip yet" depends on the hub re-rendering after the clip manifest loads; it is not reactive on its own.

## Open question

For item 4: collapse to the one "All rules fired" line with a way to reopen the rows, or keep the rows (they double as a summary) and update the spec?

## Done when

- Each of the five has a test that failed first and now passes (or, for 4, the owner's choice is built and the spec updated).

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added from P38's close-out, owner approved.
