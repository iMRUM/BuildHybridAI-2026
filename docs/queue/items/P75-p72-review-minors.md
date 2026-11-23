# P75 — P72 review minors

Status lives in the index (`../README.md`), not here.

## Why

The final review of P72 left 6 minor issues. Each is small, but two of them can show a wrong or misleading box state during the demo:
- before a stream's size is known, boxes are placed without allowing for the crop;
- the tile says "none yet" after a box result falls out of the router's log.

## Sources

- `docs/superpowers/specs/2026-11-23-p72-bounding-box-overlay-design.md`.
- `docs/queue/knowledge-log.md`: the P72 entry, "Deferred minors".
- `web/src/ui/hub/BoxOverlay.tsx`, `web/src/ui/hub/boxes.ts`, `web/src/ui/hub/SourceTile.tsx`, `web/src/ui/hub/hub.css`.
- `web/src/inference/router/stats.ts` (`LOG_SIZE`), `web/src/inference/cloud/schema.test.ts`, `web/src/inference/router/devicePrompt.test.ts`, `tools/harness/vite.config.ts` (`/save-p72`).

## Decided

- Owner, 2026-11-23: queue these as one item.
- The list:
  1. Draw nothing until the video is measured, instead of the percentage fallback.
  2. Keep the latest boxes per source outside the 200-entry log.
  3. Pin a pre-P72 snapshot of the confirm and device prompt and schema text in the off-path tests.
  4. In `/save-p72`, return 400 on a malformed path and add a body-size limit.
  5. Move the toggle into the tile header, as the P72 spec said.
  6. Make the person-box colour a design token.

## Open question

- Does the toggle fit in the tile header on a narrow tile, or does it stay in the actions row (owner's call, with a screenshot)?

## Done when

- Each of the six points has a test that failed first and now passes, or a recorded reason it was dropped.
- The web and harness suites are green.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
