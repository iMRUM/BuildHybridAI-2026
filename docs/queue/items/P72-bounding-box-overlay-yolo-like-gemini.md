# P72 — Bounding-box overlay (YOLO-like, Gemini-detected)

Status lives in the index (`../README.md`), not here.

## Why

The owner asked for a YOLO-like bounding-box option. A visual check gives only a verdict today. An optional "Show boxes" mode on each tile would draw labelled boxes around what the model saw (person, flame, cat, counter), taken from the same Nano or cloud call that already runs, with no extra cloud calls. It makes the hybrid decision visible in the demo and the UI.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 and §6 (no ML outside Firebase AI Logic), §5.3 (inference router), §10.5 (evidence and the judge's path)
- `web/src/inference/cloud/schema.ts`, `web/src/inference/cloud/prompts.ts`, `web/src/inference/router/devicePrompt.ts`
- `web/src/ui/hub` source tiles

## Decided

- Owner, 2026-11-23: only tools the hackathon rules allow. No YOLO, TF.js, MediaPipe, ONNX or any other detector: boxes come from Gemini through Firebase AI Logic (the "no ML outside Firebase AI Logic" settled choice, spec §3).
- The overlay is an option (off by default) and adds no cloud calls when it is off.

## Open question

- Can Nano reliably return boxes in its JSON schema, or does it give only labels, so that boxes are cloud-only?
- Boxes from the frame that was checked, held until the next check, or a "detect now" on demand under the cloud cap?
- Do boxes go into event snapshots and alerts, or stay on the hub only?
- How is box quality measured on the harness clips?

## Done when

- A per-tile "Show boxes" toggle draws labelled boxes from the decision's model output, for both the Nano and cloud paths (or the tile says boxes are cloud-only, if Nano cannot do them).
- No new ML dependency, shown by a test or grep check, and no extra cloud calls with the toggle off.
- The box schema and prompt changes have unit tests, and boxes line up on at least one fire clip and one cat clip.

## Log
