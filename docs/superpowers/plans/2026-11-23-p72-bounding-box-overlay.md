# P72 Bounding-box Overlay Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A per-tile "Show boxes" toggle on the hub that draws labelled boxes Gemini returned on the cloud checks that already run, with no change at all when the toggle is off.

**Architecture:** A pure box module in `inference/cloud` parses and validates `box_2d` replies. The confirm prompt and schema, and the cloud-vision prompt and schema, gain an opt-in box variant. The router tracks box-enabled sources, passes the opt-in only to cloud calls, and attaches boxes to its `Decision` records. The hub tile reads the newest boxes for its source from `snapshot().recent` and draws them as an SVG overlay mapped through `object-fit: cover`.

**Tech Stack:** TypeScript, React 19, Vite, Vitest, Firebase AI Logic (`firebase/ai`).

**Spec:** `docs/superpowers/specs/2026-11-23-p72-bounding-box-overlay-design.md`

## Global Constraints

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P72` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- No new ML dependency: nothing matching `yolo|ultralytics|tensorflow|tfjs|onnx|mediapipe|opencv|ml5|coco-ssd`.
- Toggle off: the prompts, schemas, call counts and costs are byte-for-byte the same as today. Nano's prompt never changes, even with the toggle on.
- Coordinates: `[ymin, xmin, ymax, xmax]`, integers in 0–1000.
- Parser:
  - clamp coordinates to 0–1000;
  - drop entries where min ≥ max;
  - drop boxes with area ≥ 95% of the frame;
  - trim labels to 24 characters;
  - keep at most 8 boxes.
- Boxes stay on the hub: they never go to Firestore, events, snapshots or alerts.
- Toggle state lives in `localStorage` per source, key `hearthguard.boxes.<sourceId>` = `"1"`. Off by default.
- Copy:
  - `Show boxes` / `Hide boxes`;
  - the box age caption `cloud · <ago>`;
  - with no boxes yet: `Boxes come from cloud checks, none yet`;
  - on the Nano path, add ` (on-device checks don't draw boxes)`.
- Commits end with the session's Co-Authored-By and Claude-Session lines.

## Review Focus

1. **A reply with `boxes` missing, or not an array** (older model output, truncation). The verdict must still parse exactly as today, with `boxes: []`. Test in Task 1.
2. **A portrait or 4:3 phone stream in the 16:9 tile under `object-fit: cover`.** Boxes must follow the crop. A box fully in the cropped-away area is not drawn, and one partly in it is clipped to the visible area. Test in Task 4.
3. **Toggle switched off while a confirm is in flight.** The decision may still carry boxes, but the tile must not draw them because the toggle is off. Test in Task 4.
4. **A source removed or restarted.** Its stale boxes must not reappear on a new source with another id, and the router forgets its box flag on `detach`. Test in Task 3.
5. **`localStorage` throws** (private mode, quota). The toggle still works in memory for the session. Test in Task 4.

---

### Task 1: Box model, parser, confirm prompt and schema variant

**Files:**
- Create: `web/src/inference/cloud/boxes.ts`, `web/src/inference/cloud/boxes.test.ts`
- Modify: `web/src/inference/cloud/schema.ts` (`visualSchema`, `parseVisual`), `web/src/inference/cloud/types.ts` (`ParsedVerdict`, `CloudResult`), `web/src/inference/cloud/verifier.ts` (`verifyVisual`), `web/src/inference/cloud/index.ts` (exports)
- Test: `web/src/inference/cloud/schema.test.ts`, `web/src/inference/cloud/verifier.test.ts`

**Interfaces:**
- Produces:
  - `type Box = { label: string; box: [number, number, number, number]; kind: "rule" | "person"; ruleId?: string }`
  - `parseBoxes(raw: unknown, kind: Box["kind"], ruleId?: string): Box[]` (applies the Global Constraints parser rules; the 8-box cap applies per call)
  - `capBoxes(boxes: Box[]): Box[]` (first 8)
  - `BOX_PROMPT: string`
  - `boxSchemaItem(): ObjectSchema` (`{label: string, box_2d: integer[]}`)
  - `visualSchema(opts?: { boxes?: boolean })`
  - `parseVisual(text, ruleId, opts?: { boxes?: boolean })`: returns `ParsedVerdict & { boxes?: Box[] }`
  - `verifier.verifyVisual(input, opts?: { boxes?: boolean })`: the ok `CloudResult` gets `boxes?: Box[]`

- [ ] **Step 1: Write failing tests** in `boxes.test.ts`:
  - `parseBoxes` keeps a valid `{label:"flame", box_2d:[100,200,300,400]}` as `{label:"flame", box:[100,200,300,400], kind:"rule", ruleId:"fire"}`;
  - clamps `[-5, 0, 1200, 500]` to `[0,0,1000,500]`;
  - drops `[300,200,300,400]` (min = max) and `[0,0,1000,1000]` (≥ 95%);
  - trims a 40-character label to 24;
  - drops non-objects, missing `box_2d`, `box_2d` of length 3, and non-numbers;
  - returns `[]` for `undefined`, `null` and `"x"`;
  - `capBoxes` of 10 boxes returns 8.

  In `schema.test.ts`:
  - `JSON.stringify(visualSchema()) === JSON.stringify(visualSchema({ boxes: false }))`, and equals the schema captured before the change (inline the current props list: match, confidence, alertText, note);
  - `visualSchema({boxes:true})` has `boxes` and `people` array properties;
  - `parseVisual(textWithoutBoxes, "fire", {boxes:true}).boxes` equals `[]` (Review Focus 1);
  - with boxes plus people, it returns the rule boxes (kind `"rule"`, ruleId `"fire"`) followed by the people boxes (kind `"person"`), capped at 8;
  - without opts, the result has no `boxes` key.

  In `verifier.test.ts`:
  - `verifyVisual(input)` sends a prompt equal to `CLOUD_PROMPTS[v].visual(input)`, with no `BOX_PROMPT`;
  - `verifyVisual(input, {boxes:true})` sends a prompt ending with `BOX_PROMPT` and a schema with `boxes`, and the result carries the parsed `boxes`.
- [ ] **Step 2: Run** `npm --prefix web test -- src/inference/cloud`. Expected: FAIL (missing `boxes.ts`, `opts`).
- [ ] **Step 3: Implement** `boxes.ts`.
  - `BOX_PROMPT` says to return `boxes` (one box around each thing that makes the rule true, `[]` when no match) and `people` (one box per real person, `[]` when none), each as `{"label": "<1-2 words>", "box_2d": [ymin, xmin, ymax, xmax]}` from 0 to 1000 on the **last** frame.
  - Wire it into `schema.ts`, `types.ts` and `verifier.ts`, appending `"\n\n" + BOX_PROMPT` only when `boxes` is true.
  - Export `Box`, `parseBoxes` and `BOX_PROMPT` from `index.ts`.
- [ ] **Step 4: Run** `npm --prefix web test -- src/inference/cloud`. Expected: PASS. Then run `npm --prefix web run typecheck` if it exists, else `npx --prefix web tsc --noEmit -p web`. Expected: no errors.
- [ ] **Step 5: Commit** `feat(P72): box parser and opt-in box variant of the confirm prompt`

### Task 2: Cloud-vision box variant (device prompt for the cloud only)

**Files:**
- Modify: `web/src/inference/router/devicePrompt.ts`, `web/src/inference/router/deviceModel.ts` (`FrameRunner`, `cloudVisionRunner`)
- Test: `web/src/inference/router/devicePrompt.test.ts`, `web/src/inference/router/deviceModel.test.ts`

**Interfaces:**
- Consumes: `Box`, `parseBoxes`, `capBoxes`, `boxSchemaItem` (Task 1).
- Produces:
  - `buildDevicePrompt(questions, opts?: { boxes?: boolean })`
  - `deviceCloudSchema(opts?: { boxes?: boolean })`
  - `parseDeviceReply(text, questions, opts?: { boxes?: boolean })`: on ok, `value.boxes?: Box[]`. Rule boxes come from each answer's `boxes` with `match === true`, and their `ruleId` is the question's first `ruleIds` entry. Person boxes come from top-level `people`, followed by `capBoxes`.
  - `FrameRunner` args gain `boxes?: boolean`. `cloudVisionRunner` uses `deviceCloudSchema({ boxes })`. `onDeviceRunner` ignores it.

- [ ] **Step 1: Write failing tests:**
  - `buildDevicePrompt(qs)` equals `buildDevicePrompt(qs, {boxes:false})`, and contains no `box_2d`;
  - `buildDevicePrompt(qs, {boxes:true})` contains `box_2d` and `people`;
  - `DEVICE_JSON_SCHEMA` is unchanged (no `boxes` key anywhere in its JSON);
  - `JSON.stringify(deviceCloudSchema())` equals the no-opts form, and the `{boxes:true}` form has `answers.items.properties.boxes` and `people`;
  - `parseDeviceReply` with boxes on maps a matched answer's boxes to `ruleId` `qs[0].ruleIds[0]`, ignores boxes on unmatched answers, and returns `boxes: []` when the fields are missing;
  - without opts, there is no `boxes` key;
  - `cloudVisionRunner` (with the existing fake `AI` pattern in `deviceModel.test.ts`) passes the schema with `boxes` only when `boxes: true`.
- [ ] **Step 2: Run** `npm --prefix web test -- src/inference/router/devicePrompt src/inference/router/deviceModel`. Expected: FAIL.
- [ ] **Step 3: Implement.** The prompt's box lines replace the closing "Answer with JSON only" line with one that includes `boxes` per answer and `people`. The boxes-off text stays identical.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(P72): opt-in box variant of the cloud-vision prompt`

### Task 3: Router carries boxes for box-enabled sources

**Files:**
- Modify: `web/src/inference/router/stats.ts` (`Decision`), `web/src/inference/router/router.ts` (`check`, `confirm`, public API), `web/src/ui/hub/routerPort.ts` (`HubDecision`, `HubRouter.setBoxes?`), `web/src/ui/hub/routerAdapter.tsx` (`setBoxes` passthrough, kept in `wanted`-style state so calls before ready apply once ready)
- Test: `web/src/inference/router/router.test.ts`, `web/src/ui/hub/routerAdapter.test.tsx`

**Interfaces:**
- Consumes:
  - `verifier.verifyVisual(input, {boxes})` (Task 1);
  - `FrameRunner({..., boxes})` and `parseDeviceReply(..., {boxes})` (Task 2).
- Produces:
  - `Decision.boxes?: Box[]`, `Decision.boxesAt?: number` (the decided frame's time: the last frame's `atMs` on confirm, `c.at` on vision);
  - the same two fields on `HubDecision`;
  - `router.setBoxes(sourceId: string, on: boolean): void`;
  - `HubRouter.setBoxes?(sourceId: string, on: boolean): void`.

- [ ] **Step 1: Write failing tests** in `router.test.ts`:
  - **"toggle off makes the same calls as today":** run one fire confirm and one cloud-vision check with no `setBoxes`. Assert the verifier's `verifyVisual` got no second arg (or `{boxes:false}`), the vision runner got `boxes` falsy, the device runner never got `boxes`, and no decision has a `boxes` key.
  - **"toggle on adds no calls":** run the same sequence after `setBoxes(id, true)`. The call counts are equal to the off run. The confirm decision has `boxes` from the fake verifier and `boxesAt` = the last frame's time. The vision decision has `boxes`. The Nano `frame-check` decision has no `boxes`. The device runner was never called with `boxes: true`.
  - **"detach forgets the flag" (Review Focus 4):** `setBoxes(id,true)`, detach, re-attach the same id, then confirm. The verifier is called without boxes.

  - **"boxes never reach Firestore":** with the toggle on, the fake repos' `createEvent` and `recordCloudVerdict` payloads contain no `boxes` key (`JSON.stringify` has no `"boxes"`).

  In `routerAdapter.test.tsx`, `setBoxes` called before ready reaches the inner router once ready.
- [ ] **Step 2: Run** `npm --prefix web test -- src/inference/router/router src/ui/hub/routerAdapter`. Expected: FAIL.
- [ ] **Step 3: Implement.** Keep a `Set<string>` of box-enabled source ids and delete the id on detach. Pass `{boxes:true}` to `verifyVisual` only for members, and `boxes: true` to the cloud-vision runner only when `vision` and a member. Spread `boxes`/`boxesAt` into `record` only when boxes were requested.
- [ ] **Step 4: Run** the same command, then the whole suite: `npm --prefix web test`. Expected: all PASS.
- [ ] **Step 5: Commit** `feat(P72): router attaches cloud boxes for box-enabled sources`

### Task 4: Tile toggle and overlay

**Files:**
- Create: `web/src/ui/hub/boxes.ts` (pure: `latestBoxes`, `coverRect`), `web/src/ui/hub/boxes.test.ts`, `web/src/ui/hub/BoxOverlay.tsx`, `web/src/ui/hub/useBoxToggle.ts`
- Modify: `web/src/ui/hub/SourceTile.tsx` (props `boxes`, `boxesOn`, `onToggleBoxes`, `nanoPath`), `web/src/ui/hub/HubScreen.tsx` (wire the toggle, `router.setBoxes`, `latestBoxes`), `web/src/ui/hub/hub.css`
- Test: `web/src/ui/hub/components.test.tsx` (or a new `BoxOverlay.test.tsx`)

**Interfaces:**
- Consumes: `HubDecision.boxes`/`boxesAt` and `HubRouter.setBoxes?` (Task 3).
- Produces:
  - `latestBoxes(decisions: HubDecision[] | null, sourceId: string): { boxes: Box[]; at: number } | null`: the newest decision for `sourceId` with a `boxes` key (an empty array counts, meaning "checked, nothing to box"; `null` means "none yet").
  - `coverRect(box: Box["box"], video: {w,h}, el: {w,h}): {x,y,w,h} | null`: maps 0–1000 through `object-fit: cover` (scale = max(elW/vw, elH/vh), centred crop). It clips to the element and returns `null` when nothing is visible.
  - `useBoxToggle(sourceId, storage?: Storage): [boolean, (on: boolean) => void]`: default off; reads and writes `hearthguard.boxes.<id>`; falls back to memory when storage throws.
  - `<BoxOverlay boxes video={HTMLVideoElement|null} />`: an `<svg>` absolutely positioned over `.tile-media`. It re-measures on `resize`/`loadedmetadata` via `ResizeObserver`, and draws one `<rect>` and label chip per box with class `box-rule` or `box-person`.

- [ ] **Step 1: Write failing tests** in `boxes.test.ts`:
  - `coverRect([0,0,1000,1000], {w:1920,h:1080}, {w:320,h:180})` → `{x:0,y:0,w:320,h:180}`;
  - for a portrait 1080×1920 video in a 320×180 tile, `[0,0,100,1000]` (the top 10%) is cropped away → `null`, and `[450,0,550,1000]` maps to a centred band with `w=320` (Review Focus 2);
  - `latestBoxes` returns the newest decision with boxes for the id, ignores other ids, and returns `null` with no box decisions.

  Component tests:
  - a tile with `boxesOn=false` renders no `svg.box-overlay` even when `boxes` is non-empty (Review Focus 3);
  - with it on and boxes present, it shows the label text and `cloud · ` caption;
  - with it on, `boxes=null` and `nanoPath=true`, the text is exactly `Boxes come from cloud checks, none yet (on-device checks don't draw boxes)`;
  - the button reads `Show boxes` / `Hide boxes` and calls `onToggleBoxes`;
  - audio-only tiles have no button;
  - `useBoxToggle` with a storage whose `getItem`/`setItem` throw still toggles (Review Focus 5) and persists `"1"` with a working storage.
- [ ] **Step 2: Run** `npm --prefix web test -- src/ui/hub/boxes src/ui/hub/components`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `HubScreen` calls `router.setBoxes?.(id, on)` in an effect per tile id when the toggle changes, and on mount for persisted-on ids.
  - `nanoPath` is true when the router `state` is `"running"` (not `"cloud-vision"`).
  - Colours come from existing tokens in `hub.css` / `styles.css` (rule: `--crit-text` or a warm token; person: `--cloud`), with a 2 px stroke and a label chip on a dark background.
- [ ] **Step 4: Run** `npm --prefix web test`, then `npm --prefix web run build`. Expected: all PASS, build OK.
- [ ] **Step 5: Commit** `feat(P72): Show boxes toggle and overlay on hub tiles`

### Task 5: No-new-ML-dependency guard

**Files:**
- Create: `web/src/noMlDeps.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: nothing.

- [ ] **Step 1: Write the test.** Read `web/package.json` with `fs`, and collect the keys of `dependencies`, `devDependencies` and `optionalDependencies`. Assert none matches `/yolo|ultralytics|tensorflow|tfjs|onnx|mediapipe|opencv|ml5|coco-ssd/i`. Also assert that a fixture `{ dependencies: { "@tensorflow/tfjs": "1" } }`, run through the same exported matcher, is caught, so the guard is shown to bite.
- [ ] **Step 2: Run** `npm --prefix web test -- src/noMlDeps`. Expected: PASS (the guard passes on the real file, and the fixture case is caught).
- [ ] **Step 3: Commit** `test(P72): guard against ML dependencies`

### Task 6: Harness box evidence

**Files:**
- Create: `tools/harness/boxes.html`, `tools/harness/src/boxes.ts` (pure checks and drawing), `tools/harness/src/boxes.test.ts`, `tools/harness/src/boxesPage.ts` (page wiring)
- Modify: `tools/harness/vite.config.ts` (add `boxes.html` as an input, if it lists inputs), `tools/harness/README.md` (a "Boxes (P72)" section)

**Interfaces:**
- Consumes:
  - `createCloudVerifier(...).verifyVisual(input, {boxes:true})` and `Box` (Task 1);
  - the harness's existing frame extraction (`src/media.ts`) and its Firebase/App Check setup as in `main.ts`.
- Produces:
  - `boxChecks(matched: boolean, boxes: Box[]): { ruleBoxed: boolean; allInFrame: boolean; degenerate: number }`;
  - `drawBoxes(ctx: CanvasRenderingContext2D, w: number, h: number, boxes: Box[]): void`.

- [ ] **Step 1: Write failing tests** in `boxes.test.ts`:
  - `boxChecks(true, [])` → `ruleBoxed:false`;
  - `boxChecks(true, [rule box])` → `ruleBoxed:true, allInFrame:true`;
  - `boxChecks(false, [])` → `ruleBoxed:true` (nothing to box);
  - `drawBoxes` on a fake ctx calls `strokeRect(100*w/1000, …)` once per box.
- [ ] **Step 2: Run** `npm --prefix web run test:harness`. Expected: FAIL. Then implement until it passes.
- [ ] **Step 3: Build the page.** It has a clip picker preset to `assets/demo/fire-unattended.mp4` and `tools/harness/clips/visual/gen-fire-attended.mp4`, plus a **Run (≈2 billed calls each)** button. The page runs the fire rule's confirm with boxes, draws the last frame and its boxes on a canvas, shows `boxChecks`, and offers **Download PNG**. Run `npm --prefix web run test:harness`. Expected: PASS.
- [ ] **Step 4: Live evidence.**
  - Run `HARNESS_ENV_DIR=<main checkout>/web npm --prefix web run harness`, open `http://localhost:5180/boxes.html` in the lab Chrome (Browser 1), and run both clips (about 4 billed calls on `hearthguard-2026`).
  - Save the PNGs to `docs/evidence/p72/` and look at them: the flame box must sit on the flames, and the person box on the woman.
  - If they are off, stop and report to the owner. Do not tune silently.
- [ ] **Step 5: Commit** `feat(P72): harness box page and fire-clip evidence`
