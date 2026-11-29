# P87 Demo Camera Picker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "Try the demo" opens a 14-card camera picker. Only the picked cameras and their rules are seeded. Demo cards move through their clips by themselves, and "Change cameras" round-trips from the hub.

**Architecture:** `web/src/demo/catalog.ts` becomes the single table of cards: group, tag, rule group, and bundled clip list. A generated `p53Clips.ts` holds the curated P53 clips. `seed.ts` gains `applyDemoSelection(db, hid, ids)`. A new `DemoCameraPicker` screen at `/demo/cameras` sits between the guest sign-in and the hub. `FileSource` swaps clips in place for auto-advance.

**Tech Stack:** Vite + React + TypeScript, react-router, Firebase Firestore (emulators in dev), vitest + Testing Library, the Impeccable skill for UI.

**Spec:** `docs/superpowers/specs/2026-11-29-p87-demo-camera-picker-design.md`

## Global Constraints

- You are already in this item's isolated worktree (`.worktrees/P87`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P87` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Design every new screen and control with `impeccable:impeccable`, in the existing "night watch" system (`docs/design/`, `web/src/styles.css`).
- English UI. No new media: clips come from `assets/demo/` and `assets/generated/P53/` (already licensed in `assets/generated/P53/LICENSES.md`).
- Do not change the router, the rules engine, `firestore.rules`, the Pi generator or P84's manifest.
- Deploying to hosted needs the owner's approval.
- Ids of the existing eight cameras do not change. New ids: `demo-den`, `demo-smoke`, `demo-chainsaw`, `demo-creek-calm`, `demo-waves`, `demo-waves-calm`.
- Default selection on a new demo: `demo-living`, `demo-den`, `demo-hallway`, `demo-counter`.
- Above-6 note, exact copy: "More cameras share the on-device and cloud checks, so each is checked less often."
- Auto-advance: at least 20 s on a clip (`MIN_CLIP_MS = 20_000`).
- Run web tests from `web/`: `npx vitest run <file>`. Full suite: `npm test`. Emulator tests: `npm run test:rules`.

## Review Focus

1. A guest who opens the picker with a **pre-P87 eight-camera household** sees those eight selected, and Apply trims them without touching the built-in overrides or settings. Test in Task 2.
2. **A guest's own non-demo camera** (one they added) survives every Apply. Test in Task 2.
3. **One camera of a contrast pair** deselected while the other stays: the shared rule keeps the remaining camera in `sources` and is not deleted. Test in Task 2.
4. **A double-click on Start** while an apply runs does not seed twice or navigate twice (the in-flight join, plus a busy button). Test in Task 3.
5. **Shuffle during the 20 s minimum** jumps at once, and the advance timer restarts from the new clip. Test in Task 4.

---

### Task 1: Catalog of 14 cards with curated bundled clips

**Files:**
- Create: `tools/demo/p87_curate.py` (reads the P53 eval run and writes `web/src/demo/p53Clips.ts`)
- Create: `web/src/demo/p53Clips.ts` (generated, committed)
- Modify: `web/src/demo/catalog.ts`, `web/src/demo/clips.ts`, `web/vite/demoClips.ts`, `web/src/demo/seed.ts` (only to keep compiling; the seeding logic changes in Task 2)
- Test: `web/src/demo/catalog.test.ts`, `web/src/demo/clips.test.ts`, `tools/demo/test_p87_curate.py`

**Interfaces:**
- Produces:
  - `type DemoGroup = "home" | "sounds" | "outdoors"`, with labels "At home", "Sounds", "Science & outdoors".
  - `type DemoSource = Source & { clips: readonly string[]; scenario: string; title: string; group: DemoGroup; tag: string; ruleText: string; ruleGroup: string | null; calm?: boolean }`. `clips` holds bundled paths relative to `/demo/`, for example `"fire-unattended.mp4"` or `"p53/gen-p53-flooding-p0-0.mp4"`.
  - `DEMO_SOURCES: readonly DemoSource[]`, 14 entries in the spec table's order.
  - `DEFAULT_DEMO_SELECTION: readonly string[]`.
  - `DEMO_RULE_GROUPS: Record<string, { id: string; input: CustomRuleInput-without-sources }>`, keyed by `ruleGroup`. Keys: `cat` (`demo-cat-counter`), `lab`, `classroom`, `hillside` (ids `demo-lab`, `demo-classroom`, `demo-hillside`), `creek` (id `demo-creek`), `waves` (`demo-waves`), `chainsaw` (`demo-chainsaw`). Built-in cards (fire, den, fall, baby, smoke) have `ruleGroup: null`.
  - `bundledClipUrls(sourceId): string[]`, which replaces `bundledClipUrl`. `DEMO_CLIPS: string[]` is the flat list the vite plugin serves.
  - `clips.ts`: `clipsFor()` returns every bundled clip first, then the manifest's.
- Rule texts: creek `"Water has flooded the road, or the river has burst its banks"` (name "Creek flooding", severity `warning`, `confirmInCloud: true`). Waves: P53's `dangerous-waves` detect (name "Dangerous waves", `warning`, `confirmInCloud: true`). Chainsaw: P53's `chainsaw-forest` detect (modality `audio`, name "Chainsaw in the forest", `warning`). All have actions `[{ type: "push" }]` and `cooldownSec: DEMO_COOLDOWN_SEC`. Lab, classroom, hillside and cat keep their current fields.
- `ruleText` is the card's one-line plain description (for example "Alerts when water floods the road or the creek bursts its banks"; calm cards: "Same rule. Should stay quiet."). Tags come from the spec table.

- [ ] **Step 1: Write `tools/demo/test_p87_curate.py`.** Tests: `curate(rows)` keeps only rows with `result.ok` where `match == label`. It keeps mp4 for visual rules and mp3 for `chainsaw-forest`, maps `flooding` `p` to `creek` and `n` to `creek-calm`, `dangerous-waves` to `waves` / `waves-calm`, and `chainsaw-forest` `p` to `chainsaw`. It caps each list at 8 and sorts by clip id. It skips a clip whose file is missing under `assets/generated/P53/`.
- [ ] **Step 2: Run** `python3 -m pytest tools/demo -q`. Expected: FAIL (no module).
- [ ] **Step 3: Implement `curate(rows, exists) -> dict[str, list[str]]` and `main()`.** `main()` writes `web/src/demo/p53Clips.ts` as `export const P53_CLIPS: Record<"creek" | "creek-calm" | "waves" | "waves-calm" | "chainsaw", readonly string[]>` with paths `p53/<file>`, plus a header comment naming the eval run file. Run the script, then confirm every list has at least 3 entries (print the counts).
- [ ] **Step 4: Run** the pytest again. Expected: PASS.
- [ ] **Step 5: Update `catalog.test.ts` and `clips.test.ts`.** Tests: there are 14 sources with unique ids, the six new ids are present, and the groups follow the spec table. `DEFAULT_DEMO_SELECTION` equals the four home ids. Every `clips` entry exists on disk (plain names under `assets/demo/`, `p53/` under `assets/generated/P53/`). Every `ruleGroup` resolves in `DEMO_RULE_GROUPS`, and its input with `sources: [id]` passes `validateCustomRule`. Calm cards have `calm: true` and share `ruleGroup` with their partner. `clipsFor("demo-creek")` lists P53 clips before manifest clips. `clipsFor("demo-den")` is `["/demo/fire-attended.mp4"]`.
- [ ] **Step 6: Run** `npx vitest run src/demo/catalog.test.ts src/demo/clips.test.ts`. Expected: FAIL.
- [ ] **Step 7: Implement the catalog and `clips.ts` changes.** In `web/vite/demoClips.ts`, a name starting with `p53/` resolves under `assets/generated/P53/` and any other name under `assets/demo/`, in both dev and build. Keep `seed.ts` compiling with the new shape.
- [ ] **Step 8: Run** `npx vitest run src/demo` and `npx tsc --noEmit -p .`. Expected: PASS, no type errors.
- [ ] **Step 9: Run** `npm run build`, then `ls dist/demo dist/demo/p53 | wc -l` and `du -sh dist/demo`. Expected: every curated clip is present, about 30 MB or less.
- [ ] **Step 10: Commit** `feat(demo): P87 fourteen demo cameras with curated P53 clips`.

### Task 2: Seed by selection

**Files:**
- Modify: `web/src/demo/seed.ts`, `web/src/demo/DemoEmptyHubAction.tsx` (it now calls `applyDemoSelection` with `DEFAULT_DEMO_SELECTION`; Task 3 makes it a link)
- Test: `web/src/demo/seed.test.ts`, `web/test/demo.emulator.test.ts`

**Interfaces:**
- Consumes: `DEMO_SOURCES`, `DEMO_RULE_GROUPS`, `DEFAULT_DEMO_SELECTION` (Task 1); `saveSource`, `deleteSource`, `listSources`, `createCustomRule`, `updateCustomRule`, `deleteCustomRule`, `setBuiltinOverride`, `updateSettings`, `savePresence`.
- Produces:
  - `applyDemoSelection(db: Firestore, hid: string, ids: readonly string[]): Promise<void>`. Idempotent; a second call while one runs for the same `hid` joins it.
  - `currentDemoSelection(db: Firestore, hid: string): Promise<string[] | null>`: the demo camera ids in the household, or `null` when no demo has been seeded (the picker then uses `DEFAULT_DEMO_SELECTION`).
  - `seedDemo(db, hid)` stays as `applyDemoSelection(db, hid, DEFAULT_DEMO_SELECTION)`, for existing callers.
- First-run marker: the `baby-crying` built-in override doc (`households/{hid}/rules/baby-crying`). First run order: settings, then presence (living room empty for `DEMO_EMPTY_FOR_MS`), then overrides with `baby-crying` last. Pre-P87 households already have it, so their first-run part is skipped.
- Order inside an apply: create or update rules for the selected groups, then save the missing selected sources, then delete the unselected demo sources, then delete or shrink their rules. A shared rule's `sources` is the selected members of its group, in catalog order.

- [ ] **Step 1: Write the `seed.test.ts` tests** (extend the existing mocks with `deleteSource`, `listSources`, `updateCustomRule`, `deleteCustomRule`):
  - A fresh household with the default selection writes the settings and presence once, with the `baby-crying` override last. It saves exactly the four default sources and creates only `demo-cat-counter`.
  - Selecting `["demo-creek", "demo-creek-calm"]` creates one `demo-creek` rule with `sources: ["demo-creek", "demo-creek-calm"]`.
  - With both creek cameras present, applying `["demo-creek"]` deletes `demo-creek-calm`, updates the rule's `sources` to `["demo-creek"]` and does not delete it (Review Focus 3).
  - Applying `[]` for the creek pair deletes both sources and `deleteCustomRule("demo-creek")`.
  - A pre-P87 household (the marker plus all eight sources): `currentDemoSelection` returns the eight ids, and applying four of them deletes the other four with no settings or override writes (Review Focus 1).
  - A non-demo source `"cam-1"` in `listSources` is never deleted (Review Focus 2).
  - Two concurrent calls make one set of writes.
- [ ] **Step 2: Run** `npx vitest run src/demo/seed.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `applyDemoSelection` and `currentDemoSelection` in `seed.ts`, dropping the P84-only upgrade path that this replaces.
- [ ] **Step 4: Run** `npx vitest run src/demo`. Expected: PASS.
- [ ] **Step 5: Update `web/test/demo.emulator.test.ts`.** As a guest: apply the default selection, then a selection with the creek pair, then remove one creek camera. Assert the docs in the emulator, which also proves `firestore.rules` allows every write and delete.
- [ ] **Step 6: Run** `npm run test:rules`. Expected: PASS. If the rules reject a delete, stop and report: `firestore.rules` is outside P87's scope.
- [ ] **Step 7: Commit** `feat(demo): P87 seed only the picked demo cameras`.

### Task 3: The camera picker screen (Impeccable)

**Files:**
- Create: `web/src/demo/DemoCameraPicker.tsx`, `web/src/demo/DemoCameraPicker.test.tsx`, styles in `web/src/demo/demo.css`
- Modify: `web/src/App.tsx` (route `demo/cameras` inside the authed layout), `web/src/auth/SignIn.tsx` ("Try the demo" navigates to `/demo/cameras`), `web/src/demo/useDemo.ts` (`startDemo` signs in and runs `ensureHousehold` only, with no seed; "Restart the demo" goes to `/demo/cameras`), `web/src/demo/DemoEmptyHubAction.tsx` (becomes a link "Pick demo cameras" to `/demo/cameras`), and their tests

**Interfaces:**
- Consumes: `DEMO_SOURCES`, `DEFAULT_DEMO_SELECTION`, `clipsFor` / `loadManifest`, `applyDemoSelection`, `currentDemoSelection`.
- Produces: `DemoCameraPicker({ apply?, current?, go? })`. The dependencies are injectable for tests: `apply(ids)`, `current()` returning `string[] | null`, and `go(path)`, which defaults to `window.location.assign`. A non-guest who opens the route is redirected to `/`.

- [ ] **Step 1: Invoke `impeccable:impeccable`** for the picker: three labelled groups, contrast pairs side by side, toggle cards (poster from the first clip via `<video preload="metadata" muted>` at `#t=0.1`, or "Clips still generating"), the tag, the rule line, a sticky action bar. 4 columns on a laptop, 1–2 on a phone. Save its direction notes to `docs/design/p87-camera-picker.md`.
- [ ] **Step 2: Write `DemoCameraPicker.test.tsx`:**
  - With `current` returning `null`, the four default cards have `aria-pressed="true"` and the button reads "Start with 4 cameras".
  - With `current` returning eight ids, the button reads "Show 8 cameras".
  - Tapping a card toggles it, and the count follows.
  - "Clear" disables the main button.
  - "Select all" selects 14 and shows the exact above-6 note.
  - Group headings "At home", "Sounds", "Science & outdoors" are present.
  - Every card is reachable by Tab and toggles on Space.
  - Clicking the main button twice calls `apply` once with the selected ids in catalog order, then `go("/hub")` once (Review Focus 4).
  - An `apply` rejection shows `demoErrorMessage` in a `role="alert"` and re-enables the button.
- [ ] **Step 3: Run** `npx vitest run src/demo/DemoCameraPicker.test.tsx`. Expected: FAIL.
- [ ] **Step 4: Implement** the component, route and entry changes. Update `useDemo.test.tsx`, `DemoEmptyHubAction.test.tsx` and the SignIn tests for the new navigation.
- [ ] **Step 5: Run** `npx vitest run src/demo src/auth` and `npx tsc --noEmit -p .`. Expected: PASS.
- [ ] **Step 6: Check it locally** against the emulators (`npm run dev` plus the emulators; use the `run` skill or Playwright). Try the demo → picker → pick a mixed set → Start → the hub shows exactly those cameras. Save a laptop screenshot and a 390 px-wide screenshot to `docs/evidence/p87/`.
- [ ] **Step 7: Commit** `feat(demo): P87 demo camera picker`.

### Task 4: "Change cameras" in the hub, and auto-advance

**Files:**
- Modify: `web/src/sources/file.ts`, `web/src/demo/clips.ts`, `web/src/demo/DemoShuffle.tsx`, `web/src/ui/hub/HubScreen.tsx` (one optional `hubExtra?: ReactNode` slot rendered in the hub header area; `WithHousehold` passes `<Link to="/demo/cameras">Change cameras</Link>` for guests)
- Test: `web/src/sources/file.test.ts`, `web/src/demo/clips.test.ts`, `web/src/demo/DemoShuffle.test.tsx`, `web/src/ui/hub/HubScreen.test.tsx`

**Interfaces:**
- Produces:
  - `clips.ts`: `advance(sourceId): DemoClip | undefined` gives the next clip in order, wrapping around, and stores it like `shuffle`.
  - `clips.ts`: `onDemoClipChange(sourceId, cb: (url: string) => void): () => void`, which `shuffle` and `advance` both notify.
  - `file.ts`: a demo `FileSource` sets `loop` to true only when its camera has one clip. When it has more, it loops on `ended` until `MIN_CLIP_MS` has passed since the clip started, then calls `advance`. It subscribes to `onDemoClipChange` and swaps `video.src` in place, keeping the captured stream, the Web Audio graph and the pipeline. It resets the clip start time on every swap.
  - `DemoShuffle` no longer restarts the source. It calls `shuffle`, and the swap happens through `onDemoClipChange`. The P84 "no clip yet, manifest arrived" case still restarts.
  - Fallback (spec): if a manual check in Chrome shows the captured video track ends on a `src` swap, swap by restarting the source instead (the P84 path), and note that in the item Log.

- [ ] **Step 1: Write the tests.**
  - `clips.test.ts`: `advance` walks the clips in order and wraps around. `onDemoClipChange` fires for `advance` and `shuffle`, and unsubscribing stops it.
  - `file.test.ts` (fake timers, a stub video element): a one-clip camera sets `loop = true`. A multi-clip camera replays on `ended` before 20 s and calls `advance` on `ended` after 20 s, and its `src` changes with no `close()`. A shuffle at 5 s swaps `src` at once, and the next advance needs a full 20 s from that swap (Review Focus 5).
  - `DemoShuffle.test.tsx`: a click calls `shuffle` and no longer calls `onShuffled` when the camera already had a clip.
  - `HubScreen.test.tsx`: "Change cameras" is shown for a guest household and absent for an owner household.
- [ ] **Step 2: Run** those four test files. Expected: FAIL.
- [ ] **Step 3: Implement** the changes above.
- [ ] **Step 4: Run** `npm test` and `npx tsc --noEmit -p .`. Expected: all pass.
- [ ] **Step 5: Manual check in Chrome** (local dev): on a creek camera, the clip changes after about 20 s, the tile keeps playing with no "Connecting…", and an audio card (chainsaw) keeps its level meter across a swap. If the track ends, apply the fallback and repeat the check.
- [ ] **Step 6: Commit** `feat(demo): P87 auto-advancing demo clips and Change cameras`.

### Task 5: Re-check the curated clips on the real path

**Files:**
- Create: `docs/evidence/runs/2026-11-29-p87-curated-recheck.json`, `docs/evidence/p87/recheck.md`
- Modify: `tools/demo/p87_curate.py` (an `--exclude` list of clip ids), `web/src/demo/p53Clips.ts` (regenerated)

- [ ] **Step 1: Run the harness** (`npm --prefix web run harness`, with `HARNESS_ENV_DIR` pointing at the main checkout's `web/`) in **On-device** mode on the curated positive creek and waves clips, with the `flooding` and `dangerous-waves` rules. In Chrome with Nano ready (`bench:harness-chrome`), drive the page with Playwright, read `window.__harness.lastDeviceRun`, and save it as the run JSON.
- [ ] **Step 2: Drop** every curated positive that Nano misses: it would never reach the cloud. Calm clips need no on-device run, because cloud confirmation already said no on each of them. Regenerate `p53Clips.ts` with `--exclude`. If a list falls below 3, remove that card from `DEMO_SOURCES` (and its partner if a calm card lost its pair), and record it.
- [ ] **Step 3: Write `recheck.md`:** the counts before and after per card, the dropped ids, and the reason.
- [ ] **Step 4: Run** `npm test`. Expected: PASS (the catalog file-exists and at-least-3 tests still hold).
- [ ] **Step 5: Commit** `test(demo): P87 on-device re-check of curated clips`.

### Task 6: Impeccable critique pass

**Files:** `web/src/demo/*`, `docs/design/p87-camera-picker.md`

- [ ] **Step 1: Run** `impeccable:impeccable` in critique mode on the picker (laptop and phone screenshots from Task 3) and on the hub's "Change cameras" control.
- [ ] **Step 2: Fix** every material finding. Leave nits listed with a reason.
- [ ] **Step 3: Run** `npm test`. Expected: PASS. Take fresh screenshots into `docs/evidence/p87/`.
- [ ] **Step 4: Record** the critique and its fixes in `docs/design/p87-camera-picker.md`.
- [ ] **Step 5: Commit** `style(demo): P87 Impeccable critique fixes`.

### Task 7: Hosted verification (owner approves the deploy)

- [ ] **Step 1: Ask the owner** (`AskUserQuestion`, approval) to deploy hosting. Note that this branch carries P84's commits, so deploying it ships P84's web code too.
- [ ] **Step 2: On approval, deploy** the way the repo deploys hosting (`docs/firebase.md`).
- [ ] **Step 3: In a fresh Chrome profile:** Try the demo → picker → select all → Start. Over 15 minutes, confirm that each card's rule fires at least once (hub timeline), that the calm creek and calm waves stay quiet for at least two clips each, and that "Change cameras" round-trips. Record the cloud calls used (the hub's cap readout). Save screenshots and notes to `docs/evidence/p87/hosted.md`.
- [ ] **Step 4:** Fix any card that fails by curation (drop the clip) or by removing it, then redeploy with the owner's approval, and log it.
- [ ] **Step 5: Commit** `docs(P87): hosted verification`.
