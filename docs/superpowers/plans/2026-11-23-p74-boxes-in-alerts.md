# P74 Boxes in Alerts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Carry the cloud's labelled boxes from a box-enabled hub tile onto the event's cloud verdict, and draw them over the snapshot on the alert page.

**Architecture:** Boxes ride on the verdict write that already happens (`recordCloudVerdict` on confirm, `createEvent` on cloud vision), only for sources whose **Show boxes** toggle is on. `firestore.rules` allows an optional, bounded `boxes` list in the cloud verdict. `AlertDetail` reuses P72's `BoxOverlay` in percentage mode over the uncropped `<img>`.

**Tech Stack:** TypeScript, React, Vitest, Firebase JS SDK (Firestore), Firestore rules emulator tests.

**Spec:** `docs/superpowers/specs/2026-11-23-p74-boxes-in-alerts-design.md`

## Global Constraints

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P74` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Toggle off: prompts, schemas, calls and the written verdict stay byte-for-byte as today (no `boxes` key at all).
- No extra cloud calls; Nano never draws boxes; audio events carry no boxes.
- Box limits, same as `parseBoxes`: at most 8 boxes; label 1–24 chars; `box` = 4 integers 0..1000 as `[ymin, xmin, ymax, xmax]`; `kind` ∈ `"rule" | "person"`; stored boxes have no `ruleId`.
- Never delay the snapshot upload or the alert for boxes.
- Commands run from `web/`: unit `npm test`, rules `npm run test:rules`, types `npx tsc --noEmit -p .`.

## Review Focus

- A model reply with an empty `boxes` list on a box-enabled tile must write no `boxes` key (rules and older readers see today's shape). Pinned in Task 1 and Task 2.
- A dismissed confirm on a box-enabled tile: boxes may be written with the verdict, but a fail-open or capped confirm (no verdict) writes none. Pinned in Task 2.
- Cloud vision with two rules matching one frame: each event gets only its own rule's boxes plus all person boxes. Pinned in Task 2.
- Old events (no `cloud`, or `cloud` without `boxes`) and events whose snapshot failed or stayed home render exactly as before, no overlay. Pinned in Task 4.
- A verdict with boxes on the pending → confirmed update must still pass every other rule (set-once cloud, status transition). Pinned in Task 3.

---

### Task 1: Stored box type and bounding

**Files:**
- Modify: `web/src/rules/model.ts` (around line 83, `CloudVerdict`)
- Modify: `web/src/rules/eventsRepo.ts` (`boundCloudVerdict`, line 33)
- Test: `web/src/rules/eventsRepo.test.ts`

**Interfaces:**
- Produces: `export type StoredBox = { label: string; box: [number, number, number, number]; kind: "rule" | "person" }` and `export type CloudVerdict = Omit<DeviceVerdict, "personPresent"> & { boxes?: StoredBox[] }` in `model.ts`. `export function boundBoxes(boxes: readonly { label: string; box: readonly number[]; kind: string }[] | undefined): StoredBox[] | undefined` in `eventsRepo.ts`. `boundCloudVerdict` adds `boxes` only when `boundBoxes` returns a non-empty list.

- [ ] **Step 1: Write the failing tests** in `eventsRepo.test.ts`:

```ts
describe("boundBoxes (P74)", () => {
  it("drops ruleId, clamps, trims and caps", () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ label: `x${i}`, box: [0, 0, 10, 10], kind: "rule", ruleId: "fire" }));
    const out = boundBoxes(many)!;
    expect(out).toHaveLength(8);
    expect(out[0]).toEqual({ label: "x0", box: [0, 0, 10, 10], kind: "rule" });
    expect(boundBoxes([{ label: "a".repeat(30), box: [-5, 2.4, 1200, 900], kind: "person" }])).toEqual([{ label: "a".repeat(24), box: [0, 2, 1000, 900], kind: "person" }]);
  });
  it("drops malformed boxes and returns undefined when none are left", () => {
    expect(boundBoxes([{ label: "", box: [0, 0, 10, 10], kind: "rule" }, { label: "a", box: [0, 0, 10], kind: "rule" }, { label: "a", box: [0, 0, 10, 10], kind: "cat" }])).toBeUndefined();
    expect(boundBoxes([])).toBeUndefined();
    expect(boundBoxes(undefined)).toBeUndefined();
  });
  it("boundCloudVerdict keeps today's shape without boxes", () => {
    const v = { match: true, confidence: 0.9, note: "n", latencyMs: 10 };
    expect(boundCloudVerdict({ ...v, boxes: [] })).toEqual(v);
    expect(Object.keys(boundCloudVerdict(v)!)).toEqual(["match", "confidence", "note", "latencyMs"]);
    expect(boundCloudVerdict({ ...v, boxes: [{ label: "flame", box: [1, 2, 3, 4], kind: "rule" }] })!.boxes).toEqual([{ label: "flame", box: [1, 2, 3, 4], kind: "rule" }]);
  });
});
```

- [ ] **Step 2: Run** `npx vitest run src/rules/eventsRepo.test.ts`. Expected: FAIL (`boundBoxes` not exported).
- [ ] **Step 3: Implement** the types and `boundBoxes`: drop entries whose label trims to empty, whose `box` is not 4 finite numbers, or whose kind is unknown; round and clamp to 0..1000; drop when min ≥ max after clamping; trim labels to 24; cap at 8. Check `boundDeviceVerdict` (line ~46): it spreads `boundCloudVerdict(rest)`, so a device verdict must never gain `boxes` (it has none, so nothing changes).
- [ ] **Step 4: Run** `npx vitest run src/rules/eventsRepo.test.ts` and `npx tsc --noEmit -p .`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit** `feat(P74): stored box type on the cloud verdict`.

### Task 2: Router writes boxes with the verdict

**Files:**
- Modify: `web/src/inference/router/router.ts` (`confirm` ~line 476–493; `write` vision branch ~line 428–435)
- Test: `web/src/inference/router/router.test.ts` (the P72 `describe` around lines 1230–1345)

**Interfaces:**
- Consumes: `CloudVerdict.boxes`, `boundBoxes` (Task 1, applied by the repo). `r.boxes: Box[]` from `verifyVisual(input, { boxes: true })`. `parsed.value.boxes: Box[]` on the vision path, with `ruleId` on rule boxes.
- Produces: `recordCloudVerdict(id, { ...toCloudVerdict(r), boxes }, status, text)` when the source is box-enabled and `r.boxes` is non-empty; vision `createEvent` `cloud` carries `boxes` filtered to `b.kind === "person" || b.ruleId === rule.id`.
- The vision boxes must reach `write`: add an optional `boxes?: Box[]` parameter to `write` (passed from the call at line 407 only when `wantBoxes`), not a field on `DeviceVerdict`.

- [ ] **Step 1: Replace** the P72 test "boxes never reach Firestore" with these (same file, same helpers `confirmRun`, `visionRun`):

```ts
it("toggle off writes today's verdict and events (no boxes key)", async () => {
  for (const t of [await confirmRun(false), await visionRun(false)]) {
    expect(t.events.length).toBeGreaterThan(0);
    expect(JSON.stringify(t.events)).not.toContain('"boxes"');
    expect(JSON.stringify(t.verdicts)).not.toContain('"boxes"');
  }
});
it("toggle on writes the confirm's boxes with the verdict", async () => {
  const t = await confirmRun(true);
  expect(t.verdicts[0].cloud.boxes).toEqual([flame]);
  expect(JSON.stringify(t.events)).not.toContain('"boxes"'); // the pending create has none
});
it("toggle on gives a vision event its own rule's boxes plus people", async () => {
  const t = await visionRun(true);
  const ev = t.events.find((e) => e.cloud)!;
  expect(ev.cloud.boxes.map((b: { label: string }) => b.label)).toEqual(["flame"]);
});
it("a reply with no boxes writes no boxes key", async () => { /* confirmRun(true) with the boxed verifier returning boxes: [] */ });
it("a capped confirm writes no verdict and no boxes", async () => { /* exhaust caps, confirmRun(true): failOpenEvent called, verdicts empty */ });
```

  Extend `visionReply` (or add a variant) so q1 matches with a `flame` rule box, another rule's box, and one person box; assert the event for the matching rule gets `flame` + the person box only. Fill in the two bodies above with the file's existing patterns (`boxedVerifier` override, the cap helpers used elsewhere in the file).
- [ ] **Step 2: Run** `npx vitest run src/inference/router/router.test.ts -t "toggle|boxes"`. Expected: the new toggle-on tests FAIL.
- [ ] **Step 3: Implement** in `router.ts`. In `confirm`: build `const verdict = wantBoxes && r.boxes?.length ? { ...toCloudVerdict(r), boxes: r.boxes } : toCloudVerdict(r)` and use it in both `recordCloudVerdict` calls. In the vision branch of `write`: `cloud` gets `boxes` only when the filtered list is non-empty. Keep the "no extra calls" tests above them passing unchanged.
- [ ] **Step 4: Run** `npm test`. Expected: all pass (1803+ passed, the one expected fail unchanged).
- [ ] **Step 5: Commit** `feat(P74): router writes boxes with the cloud verdict`.

### Task 3: Firestore rules for `cloud.boxes`

**Files:**
- Modify: `firestore.rules` (`isValidCloudVerdict`, line 305; rule comment block near line 79)
- Test: `web/test/firestore.rules.test.ts` (`describe("events")`, after line 439)

**Interfaces:**
- Produces: rule functions `isValidBox(b)` and `isValidBoxes(l)`; `isValidCloudVerdict` allows keys `["match","confidence","note","latencyMs","boxes"]` with `boxes` optional.

- [ ] **Step 1: Write the failing tests** in `describe("events")`:

```ts
const box = { label: "flame", box: [100, 200, 300, 400], kind: "rule" };
it("accepts cloud boxes on create and on the confirm update (P74)", async () => {
  await assertSucceeds(setDoc(ref(), event({ cloud: { ...cloud, boxes: [box, { ...box, kind: "person", label: "person" }] }, status: "confirmed" })));
  await deleteDoc(ref()); // or use a second id
  await assertSucceeds(setDoc(doc(alice(), "households/alice/events/e2"), event()));
  await assertSucceeds(updateDoc(doc(alice(), "households/alice/events/e2"), { cloud: { ...cloud, boxes: Array(8).fill(box) }, status: "confirmed" }));
});
it("refuses bad cloud boxes (P74)", async () => {
  await assertSucceeds(setDoc(ref(), event()));
  for (const bad of [
    Array(9).fill(box),
    [{ ...box, box: [-1, 0, 10, 10] }], [{ ...box, box: [0, 0, 10, 1001] }], [{ ...box, box: [0, 0, 10.5, 10] }], [{ ...box, box: [0, 0, 10] }],
    [{ ...box, kind: "cat" }], [{ ...box, label: "x".repeat(25) }], [{ ...box, label: "" }], [{ ...box, ruleId: "fire" }], "flame",
  ]) await assertFails(updateDoc(ref(), { cloud: { ...cloud, boxes: bad }, status: "confirmed" }));
});
```

  Match the file's real create-with-cloud pattern (check `event()` and whether a confirmed create is allowed; use the cloud-vision create shape the router uses). Keep the existing verdict-without-boxes test passing.
- [ ] **Step 2: Run** `npm run test:rules`. Expected: the P74 accept test FAILS (unknown key `boxes`).
- [ ] **Step 3: Implement** `isValidBox(b)`: `b is map && b.keys().hasAll(["label","box","kind"]) && b.keys().hasOnly(["label","box","kind"]) && isText(b.label, 1, 24) && b.kind in ["rule","person"] && b.box is list && b.box.size() == 4 && ` each of `b.box[0..3]` `is int && >= 0 && <= 1000`. `isValidBoxes(l)`: `l is list && l.size() <= 8 && (l.size() < 1 || isValidBox(l[0])) && … && (l.size() < 8 || isValidBox(l[7]))`. Add `&& (!("boxes" in v) || isValidBoxes(v.boxes))` and extend `hasOnly` in `isValidCloudVerdict`. Add one line to the comment block near line 79: `cloud.boxes (P74): optional, ≤ 8 {label, box[4 ints 0..1000], kind}`.
- [ ] **Step 4: Run** `npm run test:rules`. Expected: all pass (92+ emulator tests).
- [ ] **Step 5: Commit** `feat(P74): rules allow bounded cloud boxes`.

### Task 4: Boxes over the alert snapshot

**Files:**
- Create: `web/src/ui/hub/boxOverlay.css` (move the `.box-overlay`, `.box`, `.box-rule`, `.box-person`, `.box-label` rules out of `hub.css` lines 110–119, unchanged)
- Modify: `web/src/ui/hub/BoxOverlay.tsx` (import `./boxOverlay.css`), `web/src/ui/hub/hub.css`
- Modify: `web/src/ui/alerts/AlertDetail.tsx` (snapshot block ~line 220), `web/src/ui/alerts/alerts.css`
- Test: `web/src/ui/alerts/alerts.test.tsx`

**Interfaces:**
- Consumes: `ev.cloud?.boxes: StoredBox[]` (Task 1); `BoxOverlay({ boxes, video: null })`. With `video` null it places boxes by percentages, which is exact here because the alert `<img>` is `width: 100%`, auto height, not cropped. `StoredBox` is structurally a `Box` without `ruleId`, so pass it as-is.
- Produces: in `.snapshot`, a `position: relative` wrapper `.snapshot-frame` around the `<img>` plus `<BoxOverlay>`, and a `<p className="muted box-caption">Boxes from the cloud check</p>` under it. Both render only when `snap.kind === "loaded"` and the box list is non-empty.

- [ ] **Step 1: Write the failing tests** in `alerts.test.tsx`, using the file's existing render helper and fake `loadSnapshot` returning `{ kind: "loaded", url: "blob:x" }`:

```ts
it("draws the cloud's boxes over a loaded snapshot (P74)", async () => {
  // event with cloud: { ...verdict, boxes: [{ label: "flame", box: [100, 200, 500, 600], kind: "rule" }, { label: "person", box: [0, 0, 900, 300], kind: "person" }] }
  // expect screen.getByLabelText("Boxes from the cloud check") to contain "flame" and "person"
  // expect the flame box style to be left 20%, top 10%, width 40%, height 40%
  // expect screen.getByText("Boxes from the cloud check") (caption)
});
it("renders today's snapshot markup with no boxes (P74)", async () => {
  // event with cloud without boxes, and one with cloud: null: no .box-overlay, no caption, img still present
});
it("draws no boxes while the snapshot is not loaded (P74)", async () => {
  // boxes present, snapshot "uploading"/"stayed-home": no overlay
});
```

- [ ] **Step 2: Run** `npx vitest run src/ui/alerts/alerts.test.tsx`. Expected: the P74 tests FAIL.
- [ ] **Step 3: Implement.** Move the CSS (hub keeps its look; `BoxOverlay.test.tsx` and the hub tests still pass). Add `.snapshot-frame { position: relative; }` to `alerts.css`, plus the caption style if needed. Keep the `<img>` attributes and alt text unchanged.
- [ ] **Step 4: Run** `npm test` and `npx tsc --noEmit -p .`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(P74): alert page draws the cloud's boxes on the snapshot`.

### Task 5: Deploy and live check (owner in the loop)

**Files:** none (evidence: `docs/evidence/p74/`)

- [ ] **Step 1:** Ask the owner to copy the env files into the worktree: `! cp ../../web/.env*.local web/` (run from the worktree root; the path must point at the root checkout's `web/`). Wait for "Done".
- [ ] **Step 2:** Build with `npm --prefix web run build`. Expected: success.
- [ ] **Step 3:** Ask approval, then deploy: `npx -y firebase-tools@latest deploy --only firestore:rules,hosting --project hearthguard-2026`. Expected: "Deploy complete".
- [ ] **Step 4:** In the lab Chrome profile (Browser 1), turn on **Show boxes** on the fire tile and play `assets/demo/fire-unattended.mp4`. Then ask the owner to open the alert on the Pixel and send a screenshot. Save the screenshot or a hub-side alert-page screenshot to `docs/evidence/p74/`. Expected: boxes sit on the flame. Cost: about 1–2 billed confirm calls.
- [ ] **Step 5: Commit** the evidence: `docs(P74): live alert box evidence`.
