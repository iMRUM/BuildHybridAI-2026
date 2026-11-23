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
