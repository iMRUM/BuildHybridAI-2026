# P76 — P75 review minors

Status lives in the index (`../README.md`), not here.

## Why

P75's final review left six minor issues. None is visible in the demo today, but two leave a promise held only by luck:
- the "forgotten on detach" promise for a tile's boxes holds only because the tile hides old boxes;
- the narrow-tile rule hides the source name even on tiles that have no boxes toggle.

## Sources

- `docs/queue/knowledge-log.md`: the "2026-11-23: P75 done" entry, "Deferred minors".
- `docs/superpowers/specs/2026-11-23-p75-p72-review-minors-design.md`.
- `web/src/inference/router/router.ts` (the cloud-vision and confirm record calls, `boxSources`), `web/src/inference/router/stats.ts` (`forgetBoxes`).
- `web/src/ui/hub/SourceTile.tsx`, `web/src/ui/hub/hub.css` (the `tile-info` container query), `web/src/ui/hub/BoxOverlay.tsx`, `web/src/ui/alerts/AlertDetail.tsx`.
- `firestore.rules` (data-model header comment), `tools/harness/vite.config.ts` (`/save`, `/repo`), `tools/harness/src/savePng.ts` (`parsePngName`).

## Decided

- Owner, 2026-11-23: queue P75's deferred minors as one item.
- The list:
  1. A cloud call still running when a source detaches records its boxes again after `forgetBoxes`. Check `boxSources.has(source.id)` again at record time. Test: detach between the emit and the flush.
  2. Add a `SourceTile` test for a live video that never reports its size: no `.box`, caption "cloud · N s ago".
  3. Scope the under-360px rule that hides `.tile-name` to tiles with the toggle (`.tile-title:has(.tile-boxes-toggle)`).
  4. The `firestore.rules` header comment says coordinates have no leading zero. Comment only, so no deploy.
  5. With the overlay hidden from screen readers, box labels are not read out. Decide whether the hub and alert captions name them.
  6. Guard the path decode in the harness `/save` and `/repo` middlewares, as `parsePngName` does.

## Open question

- Point 5: should the captions name the boxes ("cloud · flame, person · 4 s ago"), or is the verdict text enough?

## Done when

- Each of the six points has a test that failed first, or a recorded reason it has none (point 4 is a comment).
- The web, harness and rules-emulator suites are green.
- The alert page still draws boxes over the snapshot.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-23: created from P75's final review, at the owner's request.
- 2026-11-23: done. Spec `docs/superpowers/specs/2026-11-23-p76-p75-review-minors-design.md`, plan `docs/superpowers/plans/2026-11-23-p76-p75-review-minors.md`. Session `96cf0882-9d7f-4624-9487-930647dadd68` (not dispatched).
  1. Router re-checks `boxSources` when it records latest boxes (cloud-vision and confirm); event writes keep the call-start decision. Tests: confirm/vision still running at detach, toggle off mid-call (all failed first).
  2. SourceTile test for an unmeasured live video: no `.box`, caption "cloud · … s ago". Passed on first run: it pins P75's behaviour.
  3. The under-360px container rules are scoped to `.tile-title:has(.tile-boxes-toggle)`; `hubCss.test.ts` pins it (failed first).
  4. `firestore.rules` header says "with no leading zero". Comment only: no test, no deploy.
  5. Owner chose: captions name the boxes. Hub "cloud · flame, person · 12 s ago"; alert "Boxes from the cloud check: flame, person"; labels in order, each once (`boxLabels` in `web/src/ui/hub/boxes.ts`). Tests failed first (empty-list guard passed first: today's caption already had no empty part).
  6. Harness `/save` uses `parseRunName` (400 on a bad escape), `/repo` uses `repoPath` (falls through). Tests failed first.
  - Tests: web 1862 passed + 1 expected fail (148 files); harness 143 passed + 1 skipped; rules 175 passed; `tsc --noEmit` clean. Alert page still draws boxes over the snapshot (alerts.test.tsx).
  - Final whole-branch review (fresh reviewer): no Critical/Important. Deferred minors: per-id (not per-attachment) box check in the router, a re-attach mid-call records old boxes that the tile's session check hides; the CSS test pins only the `.tile-name` scope; a label containing a comma reads as two.
