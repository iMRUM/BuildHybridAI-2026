# P75 P72/P74 Review Minors Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the ten P72/P74 review minors, each with a failing-first test or a recorded reason.

**Architecture:** Small, independent edits in the hub overlay, router stats, alert detail, box codec and Firestore rules, plus a harness middleware extraction. No behaviour changes when boxes are off.

**Tech Stack:** TypeScript, React 19, Vitest + Testing Library (jsdom), Firestore rules emulator, Vite harness.

**Spec:** `docs/superpowers/specs/2026-11-23-p75-p72-review-minors-design.md`

## Global Constraints

- Boxes off: prompts, schemas, call counts and event writes unchanged.
- The alert page (`video` null) keeps percentage placement over the uncropped snapshot.
- `isValidBoxes` stays one regex; the rules test "accepts the widest boxes, then the snapshot path, a primary ack and a secondary ack" stays green.
- Commands from `web/`: `npm test`, `npm run test:harness`, `npm run test:rules` (rules may need `--hookTimeout 60000` under load).
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_015CvHAX4p4vMtHq5QvpVmyn`.

## Review Focus

- A tile whose video never reports a size (audio-less stream stalls): no boxes, caption still says "cloud · N s ago" — test in Task 1.
- A source removed and re-added under the same id: latest boxes forgotten on detach — test in Task 2.
- `/save-p72/%E0%A4%A` (malformed percent escape): 400, server keeps running — test in Task 4.
- An event whose boxes string has `0` as a coordinate (legal) next to `00` (illegal) — tests in Task 7.
- Boxes arriving on an alert already showing its snapshot: image does not reload/flicker — test in Task 5.

---

### Task 1: Overlay fit, a11y and person token (points 1, 6, 8)

**Files:** Modify `web/src/ui/hub/BoxOverlay.tsx`, `web/src/ui/hub/boxOverlay.css`, `web/src/styles.css` (token, light + both dark blocks), `web/src/ui/hub/SourceTile.tsx` (pass `fit="cover"`), `web/src/ui/alerts/AlertDetail.tsx` (pass `fit="whole"`). Test `web/src/ui/hub/BoxOverlay.test.tsx`.

**Interfaces:** Produces `BoxOverlay({ boxes, video, fit }: { boxes: Box[]; video: HTMLVideoElement | null; fit: "cover" | "whole" })`.

- [ ] Tests: `"draws nothing over an unmeasured video"` (render `<BoxOverlay fit="cover" video={el with videoWidth 0}>` → `.box` count 0); `"places whole-image boxes by percentage"` (`fit="whole"`, `video={null}` → first `.box` style left `10%`); `"hides the overlay from screen readers"` (`.box-overlay` has `aria-hidden="true"`, no `aria-label`); `"person boxes use the --box-person token"` (read `boxOverlay.css` via `?raw` import; `.box-person` rule contains `var(--box-person)` and no `#`).
- [ ] Run `npx vitest run src/ui/hub/BoxOverlay.test.tsx` → the four fail.
- [ ] Implement: `placement` returns null for `cover` without a measure; percentages only for `whole`. `--box-person: #93b8ff` in `styles.css` (same in dark blocks; it is always over a photo).
- [ ] Run tests → pass. Commit `fix(P75): overlay waits for video size, hidden from screen readers, person token`.

### Task 2: Latest boxes outside the log (point 2)

**Files:** Modify `web/src/inference/router/stats.ts`, `web/src/inference/router/router.ts` (forget on detach), `web/src/ui/hub/routerPort.ts`, `web/src/ui/hub/routerAdapter.tsx` (pass through), `web/src/ui/hub/boxes.ts`, `web/src/ui/hub/HubScreen.tsx`. Tests: `stats.test.ts`, `web/src/ui/hub/boxes.test.ts`.

**Interfaces:** `StatsSnapshot.latestBoxes: Record<string, { boxes: Box[]; at: number }>`; `RouterStats.forgetBoxes(sourceId: string): void`; `HubRouterSnapshot.latestBoxes` (empty `{}` in `emptySnapshot`); `latestBoxes(snap: HubRouterSnapshot | null, sourceId: string): { boxes: Box[]; at: number } | null`.

- [ ] Tests: `"keeps a source's latest boxes after LOG_SIZE newer decisions"` (record one decision with boxes for s1, then 200 without → `snapshot().latestBoxes.s1.boxes` equals them); `"forgets boxes on forgetBoxes"`; an empty `boxes: []` decision replaces older boxes; hub `latestBoxes` reads the map.
- [ ] Run → fail. Implement: `record` sets the map when `d.boxes !== undefined` (at `d.boxesAt ?? d.at`); router detach calls `forgetBoxes`.
- [ ] Run web suite subset (`src/inference/router src/ui/hub`) → pass. Commit `fix(P75): latest boxes per source outlive the 200-entry log`.

### Task 3: Pre-P72 pinned prompt/schema text (point 3)

**Files:** Create `web/src/inference/__fixtures__/preP72.json` (generated once from `git show 1aed17f^:` sources via a scratch script outside the repo), tests in `web/src/inference/cloud/schema.test.ts` and `web/src/inference/router/devicePrompt.test.ts`.

- [ ] Generate fixture keys: `visualSchema`, `deviceCloudSchema`, `deviceJsonSchema`, `devicePrompt` (same `qs` as the test file), plus the cloud visual prompt for the fire rule if `prompts.ts` changed in P72 (check `git diff 1aed17f^ -- web/src/inference/cloud/prompts.ts`).
- [ ] Tests `"boxes off matches the pre-P72 text"` per key. They pass at once (no drift); prove they bite by changing one character in the current source, seeing FAIL, then reverting. Record that in the Log.
- [ ] Commit `test(P75): pin pre-P72 prompt and schema text for the boxes-off path`.

### Task 4: `/save-p72` hardening (point 4)

**Files:** Create `tools/harness/src/savePng.ts`, `tools/harness/src/savePng.test.ts`; modify `tools/harness/vite.config.ts`.

**Interfaces:** `export const MAX_PNG_BYTES = 5 * 1024 * 1024`; `parsePngName(url: string | undefined): string | null` (null on decode error or unsafe name); `readBody(req: AsyncIterable<Buffer>, max: number): Promise<Buffer | null>` (null when over max).

- [ ] Tests: `parsePngName("/%E0%A4%A")` → null (currently throws); `parsePngName("/a.png")` → `"a.png"`; `readBody` of 6 MB chunks with max 5 MB → null.
- [ ] Run `npm run test:harness` → fail. Implement; middleware returns 400 on null name, 413 on null body.
- [ ] Run → pass. Commit `fix(P75): /save-p72 rejects malformed paths and oversized bodies`.

### Task 5: One snapshot image in AlertDetail (point 9)

**Files:** Modify `web/src/ui/alerts/AlertDetail.tsx`; test `web/src/ui/alerts/alerts.test.tsx`.

- [ ] Test `"keeps the same snapshot image when boxes arrive"`: render an event without `cloud.boxes`, grab the `img`, rerender with boxes → same node (`toBe`), `.box-overlay` present, caption visible once.
- [ ] Run → fail. Implement: always render one `<div className="snapshot-frame">` holding the single `<img>`; add `<BoxOverlay fit="whole" …/>` and the caption only when boxes exist. (A conditional wrapper would remount the img; `.snapshot-frame` is only `position: relative`, harmless without boxes.)
- [ ] Run → pass. Commit `fix(P75): alert snapshot image rendered once`.

### Task 6: Router box tests (point 7)

**Files:** Test `web/src/inference/router/router.test.ts` (in `describe("createRouter: boxes (P72)")`).

- [ ] Tests: `"two rules on one cloud-vision frame each keep their own rule boxes plus people"` (two visual rules match; reply boxes for q1 and q2 plus a person; each written event's decoded `cloud.boxes` has only its rule's box and the person); `"a dismissed confirm with boxes writes no event and logs the boxes"`.
- [ ] Run. If they pass at once, record "behaviour already right, tests added as guards" in the Log. If one fails, fix `router.ts` minimally.
- [ ] Commit `test(P75): router box tests for two rules and a dismissed confirm`.

### Task 7: No zero-padded coordinates (point 10)

**Files:** Modify `web/src/rules/boxCodec.ts`, `firestore.rules` (`isValidBoxes`); tests `web/src/rules/boxCodec.test.ts`, `web/test/firestore.rules.test.ts`.

- [ ] Tests: `decodeBoxes("r|flame|0100,0,200,300")` → `[]`; `decodeBoxes("r|flame|0,0,200,300")` → one box; rules: a verdict with `boxes: "r|flame|0100,0,200,300"` is denied, `"r|flame|0,0,200,300"` is allowed.
- [ ] Run unit + `npm run test:rules` → new tests fail.
- [ ] Implement: coordinate atom `(1000|0|[1-9][0-9]{0,2})` in `PART` and in both repeats of the rules regex.
- [ ] Run → pass, including the widest-boxes canary. Commit `fix(P75): refuse zero-padded box coordinates in codec and rules`.
- [ ] Deploy: `npx -y firebase-tools@latest deploy --only firestore:rules --project hearthguard-2026` from the repo root of the worktree; record output.

### Task 8: Toggle in the tile header (point 5)

**Files:** Modify `web/src/ui/hub/SourceTile.tsx`, `web/src/ui/hub/hub.css`; test `BoxOverlay.test.tsx`.

- [ ] Test `"the boxes toggle sits in the tile header"`: `screen.getByRole("button", {name: "Show boxes"}).closest(".tile-title")` not null.
- [ ] Run → fail. Implement: move the button into `.tile-title` after the badge.
- [ ] Run → pass. Screenshot the hub at the narrowest tile width (dev server, a file source); ask the owner: header vs actions row. If actions row, revert the move and record the reason.
- [ ] Commit `fix(P75): boxes toggle in the tile header`.

### Final

- [ ] `npm test`, `npm run test:harness`, `npm run test:rules` all green; record counts.
- [ ] Whole-branch review by a fresh reviewer; fix or report findings.
- [ ] `/pick done P75`, then finishing.
