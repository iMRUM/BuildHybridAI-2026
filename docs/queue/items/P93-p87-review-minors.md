# P93 — P87 review minors

Status lives in the index (`../README.md`), not here.

## Why

P87's final whole-branch review left five minor findings that were deferred to land the demo picker before the deadline. Each one is small, but a judge or guest can hit them.

## Sources

- `docs/queue/knowledge-log.md` (P87 entry, "Deferred minors")
- `docs/queue/items/P87-demo-camera-picker-3x3-scenario-grid-an.md` (Log)
- `web/src/demo/seed.ts`, `web/src/demo/DemoCameraPicker.tsx`, `web/src/demo/demo.css`, `web/src/ui/hub/useHubSources.ts`

## Decided

Owner approved adding it (2026-11-29). Fix the five:

1. A second Shuffle (or an auto-advance) while a camera restart is running is dropped by the `rt.restarting` guard in `useHubSources.retry`. The saved clip and the playing clip then disagree.
2. `applyDemoSelection` rewrites a demo rule's `sources` to demo cameras only, so a guest's own camera added to that rule is dropped; it also deletes the rule even when the guest's camera is still on it.
3. Concurrent `applyDemoSelection` calls with different picks join the first call, so the second selection is lost.
4. The picker's sticky action bar can cover a focused or scrolled-to card (needs `scroll-padding-bottom`).
5. The first apply of all 13 cameras takes about 10 s ("Setting up the cameras…"), because the Firestore writes run one after another.

## Open question

For item 5: batch the writes (a Firestore batch or parallel writes) or show progress? Do the rules allow a batch?

## Done when

- Each of the five has a test that failed first and now passes.
- A fresh guest's select-all apply finishes in 3 s or less on the hosted demo, or the picker shows progress while it runs.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added from P87's close-out, owner approved.
