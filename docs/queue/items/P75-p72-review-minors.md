# P75 — P72 review minors

Status lives in the index (`../README.md`), not here.

## Why

The final reviews of P72 and P74 left 10 minor issues (6 from P72, 4 from P74). Each is small, but two of them can show a wrong or misleading box state during the demo:
- before a stream's size is known, boxes are placed without allowing for the crop;
- the tile says "none yet" after a box result falls out of the router's log.

## Sources

- `docs/superpowers/specs/2026-11-23-p72-bounding-box-overlay-design.md`.
- `docs/queue/knowledge-log.md`: the P72 entry, "Deferred minors".
- `web/src/ui/hub/BoxOverlay.tsx`, `web/src/ui/hub/boxes.ts`, `web/src/ui/hub/SourceTile.tsx`, `web/src/ui/hub/hub.css`.
- P74: `docs/superpowers/specs/2026-11-23-p74-boxes-in-alerts-design.md`, the knowledge-log P74 entry, `web/src/ui/alerts/AlertDetail.tsx`, `web/src/rules/boxCodec.ts`, `firestore.rules` (`isValidBoxes`), `web/src/ui/hub/boxOverlay.css` (the box styles moved here from `hub.css`).
- `web/src/inference/router/stats.ts` (`LOG_SIZE`), `web/src/inference/cloud/schema.test.ts`, `web/src/inference/router/devicePrompt.test.ts`, `tools/harness/vite.config.ts` (`/save-p72`).

## Decided

- Owner, 2026-11-23: queue these as one item.
- The list:
  1. Draw nothing until the video is measured, instead of the percentage fallback.
  2. Keep the latest boxes per source outside the 200-entry log.
  3. Pin a pre-P72 snapshot of the confirm and device prompt and schema text in the off-path tests.
  4. In `/save-p72`, return 400 on a malformed path and add a body-size limit.
  5. Move the toggle into the tile header, as the P72 spec said.
  6. Make the person-box colour a design token (now in `web/src/ui/hub/boxOverlay.css`).
- Owner, 2026-11-23: fold in P74's four deferred minors:
  7. Add router tests for two rules matching one cloud-vision frame, and for a dismissed confirm with boxes. Each event should keep only its own question's rule boxes plus every person box.
  8. In `AlertDetail`, stop screen readers saying "Boxes from the cloud check" twice. Either hide the overlay from them and keep the visible caption, or drop the caption.
  9. Render the snapshot `<img>` once in `AlertDetail`, wrapped only when boxes exist.
  10. Refuse zero-padded coordinates (`0100`) in `decodeBoxes` and in the `isValidBoxes` regex in `firestore.rules`. That means a rules test and a rules deploy. Event writes sit near the 1000-expression limit, so keep it one regex, and keep the "widest boxes" rules test green.
- **Careful with point 1:** P74's alert page relies on `BoxOverlay`'s percentage placement when `video` is null, because the snapshot `<img>` is shown uncropped. "Draw nothing until measured" must apply to video tiles only.

## Open question

- Does the toggle fit in the tile header on a narrow tile, or does it stay in the actions row (owner's call, with a screenshot)?

## Done when

- Each of the ten points has a test that failed first and now passes, or a recorded reason it was dropped.
- The web, harness and rules-emulator suites are green.
- The alert page still draws boxes over the snapshot.
- If point 10 changes `firestore.rules`, it is deployed to `hearthguard-2026`.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-23: amended. Folded in P74's four deferred minors (points 7-10), at the owner's request. Touches gained `web/src/ui/alerts`, `web/src/rules`, `firestore.rules` and `hosted:firebase`. Point 1 must keep percentage placement for the alert image.
- 2026-11-23: done. Spec `docs/superpowers/specs/2026-11-23-p75-p72-review-minors-design.md`, plan `docs/superpowers/plans/2026-11-23-p75-p72-review-minors.md`. Session `bae3e23a-5910-46fe-bbe7-5495558e20d3` (`claude --resume bae3e23a-5910-46fe-bbe7-5495558e20d3`). Claimed with `--force` over P45's `tools/harness` overlap (no shared files), with the owner's OK.
  1. `BoxOverlay` has `fit: "cover" | "whole"`. Tiles (`cover`) draw nothing until the video is measured; the alert image (`whole`) keeps percentages. Test failed first.
  2. `RouterStats` keeps the newest boxes per source outside the log (`latestBoxes`), forgotten on detach; the tile reads that map. Tests failed first (stats, and a router detach test with `forgetBoxes` removed).
  3. `web/src/inference/preP72.fixture.json`, generated from `1aed17f^`, pins the boxes-off device prompt, device cloud and Nano schemas, and the vision schema. Could not fail first (no drift); a one-off mutation turned 3 tests red, then restored. `prompts.ts` needs no pin: P72 never changed it.
  4. `/save-p72` moved to `tools/harness/src/savePng.ts`: a malformed path is a 400, a body over 5 MB a 413. Test failed first (missing module).
  5. The toggle is in the tile header. Owner chose, from screenshots (`docs/evidence/p75/`), to keep it there and drop it to its own line under 360px (container query on `.tile-info`). Header-placement test failed first.
  6. Person boxes use the `--box-person` token. Test failed first.
  7. Router tests: two custom rules on one cloud-vision frame each keep their own rule box plus the person; a dismissed confirm keeps its boxes on the log and verdict. Behaviour was already right; a mutation turned both red.
  8. The overlay is `aria-hidden`; the visible caption says it once. Test failed first.
  9. `AlertDetail` renders one `<img>` in an always-present `.snapshot-frame`; the image node survives boxes arriving. Test failed first.
  10. `decodeBoxes` and `isValidBoxes` use `(1000|0|[1-9][0-9]{0,2})`, so `0100` and `00` are refused. Unit and rules tests failed first. **Deployed** `firestore:rules` to `hearthguard-2026` ("released rules firestore.rules").
  - Tests at `4e9591d`: web 1852 passed + 1 expected fail (148 files); harness 136 passed + 1 skipped; rules emulator 175 passed (incl. the widest-boxes canary); `tsc` clean.
  - Final whole-branch review (fresh reviewer): 0 critical, 0 important, 7 minor, all deferred (see the knowledge log).
