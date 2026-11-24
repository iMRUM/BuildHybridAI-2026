# P72 — Bounding-box overlay (Gemini-detected) — design

Date: 2026-11-23. Item: `docs/queue/items/P72-bounding-box-overlay-yolo-like-gemini.md`.

## Session lines (keep through plan and execution)

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P72` first, which closes the item and then finishes the branch.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Intent

The owner wants a YOLO-like option: labelled boxes on a camera tile showing what the model looked at. It makes the hybrid decision visible in the demo and the hub. The boxes come from Gemini through Firebase AI Logic, on calls that already run. There is no detector library and there are no extra cloud calls.

## Goals

- A per-tile **Show boxes** toggle, off by default.
- With it on, the cloud calls that already run for that tile also return boxes. The tile draws them over the live video.
- Boxes cover only what the rules ask about (flame, smoke, cat, counter, the fallen person…) plus every person (owner, 2026-11-23: option A). Boxes do not cover every object in the scene.

## Non-goals

- Boxes in event snapshots, alerts or Firestore (owner approved hub-only). A follow-up item can add them.
- A "Detect now" button or any call made only to get boxes (owner chose A over B).
- Boxes from Nano (see the spike below).
- Scoring boxes against hand-drawn reference boxes (none exist).

## Anti-goals

- Any new ML dependency: YOLO, TF.js, MediaPipe, ONNX, OpenCV and the like (owner, 2026-11-23; spec §3).
- Any change to prompts, schemas, calls or costs for tiles with the toggle off. The off path must be byte-for-byte the same as today.
- Drawing confident but wrong boxes. A judge seeing a box in the wrong place is worse than no box.

## Evidence: Nano spike (2026-11-23, throwaway)

- **Setup:** a scratch page in the lab Chrome profile (Browser 1) called the Prompt API directly. It used today's device prompt plus a `boxes` field (`box_2d`, 0–1000, `[ymin, xmin, ymax, xmax]`) and a `people` box list, under a JSON schema constraint.
- **Frames:** the NIST tree-fire frame, `gen-fire-attended`, `stove-gas-flame` and `child-kneeling`, 2 runs each.
- **Verdicts:** right on all 8 runs, at 2.7–4.8 s.
- **Boxes:** unusable.
  - The tree-fire box missed the flames on one run and covered the whole frame on the other.
  - The candle boxes sat on the table.
  - The stove's flame and smoke got the same box, and once a box in an empty corner.
  - The child got a whole-frame box, then two wrong boxes.
  - The woman in `gen-fire-attended` was missed on 1 of 2 runs.
- **Decision:** boxes are **cloud-only**. With the toggle on, a tile on the Nano path says so, and Nano's prompt never changes.

## Approaches considered

- **A. Boxes ride on cloud checks that already run (chosen by the owner).** Cloud confirm and cloud-vision mode return boxes for the frame they decided on. Zero extra calls and no change to the privacy promise. Quiet rooms show no boxes until a cloud check runs, which is fine for the demo, since the fire clip triggers a confirm.
- **B. A, plus a "Detect now" button under the cap and consent.** Rejected: each press sends a frame out of the home that the privacy promise does not cover today, and it costs money.
- **Boxes from Nano on every check.** Rejected by the spike above.
- **A local detector (YOLO etc.).** Ruled out by the hackathon rules and spec §3.

## Design

### Box model and parsing (`web/src/inference/cloud`)

- `Box = { label: string; box: [ymin, xmin, ymax, xmax]; kind: "rule" | "person"; ruleId?: string }`, with coordinates in 0–1000 (Gemini's native `box_2d` convention).
- A pure `parseBoxes(raw)`:
  - drops malformed entries and boxes where min ≥ max;
  - clamps coordinates to 0–1000;
  - trims labels to 24 characters and caps the list at 8 boxes;
  - drops boxes covering ≥ 95% of the frame (the degenerate "whole image" answer seen in the spike).

  Unit tested.
- `withBoxes(schema)` adds the box fields to a response schema:
  - for the confirm `visualSchema()`: `boxes: [{label, box_2d}]` and `people: [{label, box_2d}]`;
  - for `deviceCloudSchema()` (cloud-vision mode): `boxes` per answer, plus `people`.
- **Box prompt paragraph.** One extra paragraph is appended to the prompt only when boxes are on. It reads roughly: "Also return `boxes`: one box around each thing that makes the rule true, and `people`: one box per person, as `box_2d` [ymin, xmin, ymax, xmax] from 0 to 1000 on the last frame." The prompt version does not change. A test asserts that the prompt text and schema with boxes off equal today's output.

### Router (`web/src/inference/router`)

- The router gets `setBoxes(sourceId, on)` and keeps the set of sources whose toggle is on.
- **Confirm:** for a box-enabled source, `verifyVisual` is called with `boxes: true`. The result carries `boxes` for the last frame sent.
- **Cloud-vision mode:** `cloudVisionRunner` uses the box variant of the prompt and schema for box-enabled sources.
- **Nano path:** never changes.
- The decision record (`HubDecision`) gets optional `boxes?: Box[]` and `boxesAt` (the time of the frame the boxes belong to). It is set only on cloud `confirm` / `vision` decisions from box-enabled sources.
- Boxes are not written to Firestore, events or snapshots.
- **No-extra-calls test.** A router test runs the same trigger sequence with the toggle off and on. It asserts the same number of cloud calls, and that the off run's prompts and schemas match today's.

### Tile (`web/src/ui/hub`)

- A small **Show boxes** toggle in the tile header, on video tiles only.
- The toggle state is per source, saved in `localStorage` on the hub (my call: a display preference of this laptop, not household data).
- When on, an absolutely positioned overlay (SVG or canvas, the builder's call) is drawn over the `<video>`:
  - It maps 0–1000 coordinates to the video's displayed content rectangle, accounting for `object-fit` letterboxing.
  - Rule boxes and person boxes get distinct, accessible colours from the design system tokens.
  - Each box has a label chip (rule boxes also show the rule's name or the model's label).
- Under the overlay, a caption: "cloud · 12 s ago". The boxes stay until the next box-bearing decision for that tile (my call). They are cleared when the source ends or restarts.
- With the toggle on and no boxes yet, the caption reads "Boxes come from cloud checks, none yet". On the Nano path the extra words "(on-device checks don't draw boxes)" make the hybrid split explicit.
- Off by default. The tile with the toggle off renders exactly as today.

### No new ML dependency check

A unit test reads `web/package.json` (dependencies and devDependencies). It fails on any package matching `yolo|ultralytics|tensorflow|tfjs|onnx|mediapipe|opencv|ml5|coco-ssd`.

### Harness (quality evidence)

- The harness's cloud mode gets a **boxes** option. It runs the confirm prompt with boxes on selected visual clips and renders each clip's last frame with its boxes to a PNG, downloaded for the item Log. It also reports, per clip:
  - every matched rule has ≥ 1 box;
  - every box lies inside the frame and is not degenerate.
- **Run on:**
  - `assets/demo/fire-unattended.mp4` (must line up);
  - `gen-fire-attended.mp4` (flame and person boxes).
- **Cost:** about 4 calls on `hearthguard-2026`, billed. The quota project ended on 2026-11-22.

## Done when (amended)

- The per-tile **Show boxes** toggle draws labelled boxes from the cloud decision's model output. On the Nano path the tile says boxes are cloud-only (spike evidence above).
- The test proves no new ML dependency, and the router test proves no extra cloud calls with the toggle off (or on).
- The box schema, prompt and parser changes have unit tests.
- Boxes line up on the fire clip, shown with a harness PNG in the Log.
- **Cat clip dropped (owner, 2026-11-23):** no CC0 or public-domain cat-on-counter footage without logos exists.
  - Searched: Wikimedia Commons and Openverse (Flickr, StockSnap, rawpixel), CC0 and PDM only.
  - Commons cat-on-counter files are CC BY-SA.
  - The CC0 candidates show brand logos (a bar, a pet shop) or no counter, and one was deleted.

## Left to the builder

- SVG or canvas for the overlay; exact colours from the existing tokens; the toggle's icon.
- How `boxes: true` flows through `VisualInput` or verifier options.
- Whether `boxesAt` comes from the frame's `atMs` or from the decision time.
