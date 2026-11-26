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

- 2026-11-23: **Done.** This session can be resumed with `claude --resume 99874dd2-f90c-4524-9e33-a51d5eab9be6`.
  - **Decisions (owner):**
    - Boxes cover the rule's things plus every person, not every object.
    - Boxes come only from cloud checks that already run (no "Detect now" button).
    - Boxes stay on the hub: they never go into events, snapshots or alerts.
    - The cat clip is dropped. No CC0 or public-domain cat-on-counter footage without logos exists: the Commons files are CC BY-SA, and the CC0 candidates show bar or pet-shop logos or were deleted.
  - **Nano spike** (throwaway, lab Chrome, 4 frames × 2 runs):
    - Verdicts were right on all 8 runs, at 2.7–4.8 s.
    - Boxes were off target: the fire box missed the flames or covered the whole frame, the candle box sat on the table, a person box covered the whole frame, and one person was missed.
    - So boxes are cloud-only. Nano's prompt is unchanged, and the tile says "(on-device checks don't draw boxes)".
  - **What changed:**
    - `web/src/inference/cloud/boxes.ts`: parser that clamps to 0..1000 and drops empty boxes, boxes covering ≥ 95% of the frame, and anything past 8 boxes.
    - Opt-in `{ boxes: true }` on `verifyVisual`, `visualSchema` and `parseVisual`.
    - Opt-in box variant of the cloud-vision prompt and schema (`devicePrompt.ts`, `cloudVisionRunner`).
    - `router.setBoxes(id, on)`; decisions carry `boxes`/`boxesAt` on cloud confirm and vision checks only.
    - The adapter re-applies the flag on (re)attach.
    - Hub tile: a **Show boxes** toggle (saved in localStorage per source, off by default) and an overlay mapped through `object-fit: cover`.
    - No rule box for a "no" or for a low-confidence "yes".
    - Boxes from before a source restart are hidden.
    - `web/src/noMlDeps.test.ts` guards against ML dependencies.
    - Harness page `tools/harness/boxes.html`.
  - **Tests:** web `npm --prefix web test` → 147 files, 1803 passed + 1 expected fail. Harness `npm --prefix web run test:harness` → 124 passed, 1 skipped. `npm --prefix web run build` OK.
  - **Live:** 2 billed calls on `hearthguard-2026` (one per clip).
    - `tree-fire-full`: the fire box sits on the burning tree.
    - `gen-fire-attended`: the candle-flame box is on the wick, and the person box is on the woman.
    - Evidence: `docs/evidence/p72/*.png`.
  - **Final review:** a fresh reviewer said "with fixes": 0 critical, 2 important, both fixed RED→GREEN. 8 minors are deferred and listed in the knowledge log.
  - **Spec:** `docs/superpowers/specs/2026-11-23-p72-bounding-box-overlay-design.md`. **Plan:** `docs/superpowers/plans/2026-11-23-p72-bounding-box-overlay.md`.
