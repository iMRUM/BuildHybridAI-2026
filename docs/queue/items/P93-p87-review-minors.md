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
- 2026-11-30: done (session 3b9e10fc). Spec `docs/superpowers/specs/2026-11-30-p93-p87-review-minors-design.md`, plan `docs/superpowers/plans/2026-11-30-p93-p87-review-minors.md`.
  - **1, Shuffle mid-restart:** `useHubSources.retry` marks `retryPending` instead of dropping it; one more restart runs when the current one ends (several merge into one). Tests "P93: retries during a restart merge into one more restart", "P93: a shuffle during a restart of a file source restarts it again" (RED: start called 2 times, not 3).
  - **2, guest cameras on demo rules:** a demo rule's sources are the guest's own ids already on it plus the picked demo cameras (12 at most, picked kept); with no picked camera it is deleted only when no guest camera is left; `"all"` stays `"all"`. Four tests "P93: …" in `seed.test.ts`.
  - **3, concurrent applies:** a same-pick call joins; a different pick queues one follow-up that runs after the current apply settles, latest pick wins, and a failed run does not block it. Two tests.
  - **4, sticky bar:** `html:has(.demo-picker) { scroll-padding-bottom: 6rem }`, 8.5rem at ≤30rem. `pickerScroll.test.ts`. Checked on the hosted picker with the same rule injected (worktree has no `.env.local`): a focused card sat 78px (1280) / 120px (390) under the bar before, 18px / 16px clear after. Impeccable polish (scoped): no change.
  - **5, setup speed:** writes go out in parallel phases (first-run writes, then the marker; rules; cameras; deletes), each phase waits for all its writes (`allSettled`) before settling. Tests: all 13 saves start together; rules before cameras; marker after the other overrides; a failed write settles only after its siblings stop. Hosted baseline before P93: select-all apply 11.6 s. Hosted timing after P93: measured after the deploy from master (next Log line).
  - Tests: `cd web && npm test` → 188 files, 2762 passed, 1 expected fail; `npx tsc --noEmit -p .` clean.
  - Final whole-branch review (fresh reviewer): 1 Important fixed (sibling writes kept landing after a failed phase settled); 5 Minor deferred: a demo rule kept alive by a deleted guest camera's id; demo cameras a guest put on another group's demo rule are dropped (predates P93); a follow-up whose last pick equals the running one re-runs (idempotent); camera and rule deletes are two phases; a stacked JSDoc in `seed.ts`.
- 2026-11-30: hosted check after the deploy from master `6408685` (live bundle `index-DGLuTz13.js`). A fresh guest's select-all → Start, timed from the click to leaving for `/hub`: 4.08 s, 4.12 s, 4.20 s (with the hub's load: 4.8 to 5.0 s); before P93: 11.6 s. This misses the 3 s target; the Start button reads "Setting up the cameras…" for the whole wait. Owner accepted 4.1 s (2026-11-30, deadline day: no more code or redeploy). The 3 s line of *Done when* is amended to this. Changing the pick on an existing guest (trim to 4): 6.2 s, one run. A camera-count label or fewer round trips (`saveSource` reads before every write) are the next steps if it matters later.
