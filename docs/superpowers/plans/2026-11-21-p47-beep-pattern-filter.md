# P47 Beep-Pattern Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove the T3 beep detector never loses a real (incl. distant) smoke alarm, and make the harness score smoke-alarm the way the hub does (filtered by the pattern).

**Architecture:** A pure `detectAlarmPattern(pcm, rate)` in `web/src/triggers/beeps.ts` runs `BeepTracker` + `matchAlarmPattern` over a whole buffer. Node stress tests (ffmpeg-decoded real clips, generated variants) pin its behaviour. The harness decodes each audio clip in the browser, calls the same helper, and a pure scoring filter turns a pattern-less smoke-alarm "match" into a dismissal, reporting raw and filtered stats.

**Tech Stack:** TypeScript, Vitest, ffmpeg (test-only decode), Web Audio `OfflineAudioContext` (harness).

**Spec:** `docs/superpowers/specs/2026-11-21-p47-beep-pattern-filter-design.md`

## Global Constraints

- No ML: plain signal processing only.
- Recall on smoke-alarm positives stays 100% — no change may make a real or generated-distant alarm lose T3.
- The hub's live path (`web/src/inference/router/audio.ts`) is not changed (owner, 2026-11-21: no live pre-filter).
- Part 2 (Tasks 3–4) starts only after P46 is merged into `master`; build on that master.
- Heavy cloud runs only on quota project `fbailogic26vrt-3058`, before Mon 2026-11-23 23:59 PT.
- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P47` first, which closes the item and then finishes the branch.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).

## Review Focus

1. A pattern that completes late in a clip (alarm starts near the end): `detectAlarmPattern` must check the final segments after the loop, as `beeps.test.ts`'s `patternOf` does — test "T3 ending at the buffer's last sample" in Task 1.
2. A buffer shorter than one analysis window or empty: returns `null`, no throw — test in Task 1.
3. Sample rate other than 16 kHz in the harness decode: the browser must resample to 16 kHz before detection — test of `decodeAudioPcm` output length in Task 3 (rate assertion).
4. Smoke-alarm results that are errors (`ok: false`) must stay errors, not become filtered dismissals — test in Task 3.
5. Clips with no smoke-alarm label (other audio rules) are untouched by the filter — test in Task 3.

---

### Task 1: `detectAlarmPattern` helper

**Files:**
- Modify: `web/src/triggers/beeps.ts`, `web/src/triggers/index.ts` (export it with `AlarmPattern`)
- Test: `web/src/triggers/beeps.test.ts`

**Interfaces:**
- Produces: `detectAlarmPattern(pcm: Float32Array, rate: number, windowMs = 50): "t3" | "t4" | null`

- [ ] **Step 1: Write failing tests** in `beeps.test.ts`: replace the local `patternOf` with `detectAlarmPattern(sig, RATE)` in every existing test (they must keep passing), and add:
  - `"returns null for an empty or sub-window buffer"`: `detectAlarmPattern(new Float32Array(0), RATE)` and `detectAlarmPattern(silence(0.01), RATE)` are `null`.
  - `"finds T3 ending at the buffer's last sample"`: `concat(silence(1), tone(3100,0.5,0.3), silence(0.5), tone(3100,0.5,0.3), silence(0.5), tone(3100,0.5,0.3))` → `"t3"`.
- [ ] **Step 2: Run** `npm --prefix web test -- src/triggers/beeps.test.ts` — expect FAIL (`detectAlarmPattern` not exported).
- [ ] **Step 3: Implement** in `beeps.ts`: windows of `round(windowMs·rate/1000)` samples, `push` each into a fresh `BeepTracker`, check `matchAlarmPattern(segments(at − 6000), at)` per window (6000 = engine's `PATTERN_LOOKBACK_MS`), and once more at the end with an extra closing push of a silent window so an open last beep closes. Return the first pattern found.
- [ ] **Step 4: Run** the same command — PASS; then `npm --prefix web test -- src/triggers` — all PASS.
- [ ] **Step 5: Commit** `feat(P47): detectAlarmPattern over a whole buffer`.

### Task 2: Stress tests on real and generated clips (+ tuning if needed)

**Files:**
- Create: `web/src/triggers/alarmStress.test.ts` (`// @vitest-environment node`, `describe.skipIf(!hasFfmpeg)`)
- Possibly modify: `web/src/triggers/beeps.ts`, `web/src/triggers/defaults.ts` (tuning notes)

**Interfaces:**
- Consumes: `detectAlarmPattern` (Task 1); `decodeClip`, `hasFfmpeg` from `clipFixtures.ts`; `tone`, `noise`, `silence`, `concat`, `mix`, `RATE` from `testSignals.ts`.
- Produces: local test helpers `scale(sig, g)`, `echo(sig, delayMs, gain)`, `pink(sec, amp, seed)` (pink via a simple 3-pole filter of `noise`).

- [ ] **Step 1: Write the tests.** Clip lists are read from `tools/harness/clips/manifest.json` (audio entries), so P45 additions are covered automatically:
  - `"every smoke-alarm positive shows a pattern"`: each clip with `labels["smoke-alarm"] === true` → `detectAlarmPattern(decodeClip(file), RATE)` is `"t3"`.
  - `"no negative clip shows a pattern"`: each audio clip with `labels["smoke-alarm"] === false` → `null`.
  - `"distant alarms keep T3"` (`it.each` over positives × variants): variants are gain 0.25 and 0.1; each gain mixed with pink noise at amp 0.005 and 0.02; and `echo(sig, 120, 0.4)` on the gain-0.25 version. Each → `"t3"`.
  - `"appliance beeps at 3 kHz show no pattern"` (synthetic, `it.each`): continuous 1.5 s tone ×2 with 1 s gaps; 10 chirps of 0.15 s on / 0.15 s off; two 0.5 s beeps; 1 s on / 1 s off ×4. Each → `null`.
  - `"known limit: a tone copying T3 exactly passes"`: 0.5 s on/off ×3 at 3000 Hz then 1.5 s off → `"t3"`, with a comment that rhythm and pitch cannot separate it.
- [ ] **Step 2: Run** `npm --prefix web test -- src/triggers/alarmStress.test.ts`. Record which cases fail.
- [ ] **Step 3: If a positive or distant variant fails**, use superpowers:systematic-debugging on it (print its segments), then loosen the single smallest constant that restores it (`beepBandRatio`, `MIN_BEEP_DBFS`, `BEEP_BELOW_PEAK_DB`, T3 `on`/`gap` windows). If an appliance case fails, tighten only if every positive and variant still passes; otherwise document it as a limit test like the T3 copy. Update the tuning note in `defaults.ts` with each change and its reason.
- [ ] **Step 4: Run** `npm --prefix web test` — all PASS (includes `realClips.test.ts`).
- [ ] **Step 5: Commit** `test(P47): stress the T3 detector on distant alarms and appliance beeps`.

### Task 3: Harness decode and smoke-alarm filter (after P46 merges)

**Files:**
- Modify: `tools/harness/src/media.ts`, `tools/harness/src/metrics.ts`
- Test: `tools/harness/src/metrics.test.ts`, `tools/harness/src/media.test.ts`

**Interfaces:**
- Consumes: `detectAlarmPattern`, `AlarmPattern` from `web/src/triggers` (import `../../../web/src/triggers/beeps` directly to avoid browser-only modules).
- Produces:
  - `decodeAudioPcm(file: string, rate = 16000): Promise<Float32Array>` in `media.ts` (fetch `repoUrl(file)`, `decodeAudioData`, render mono through `OfflineAudioContext(1, ceil(duration·rate), rate)`).
  - `filterSmokeAlarm(outcomes: Outcome[], patternOf: (clipId: string) => AlarmPattern): Outcome[]` in `metrics.ts`.

- [ ] **Step 0: Gate.** `git fetch`; check P46 is merged into `origin/master` (`git branch -r --merged origin/master | grep P46` or the queue index shows P46 `done`). If not, stop and report "Part 1 done; Part 2 waits for P46" to the user. If yes, `git merge --no-edit origin/master`, then re-read `media.ts`, `metrics.ts` and `main.ts` (P46 rewrote them) before going on.
- [ ] **Step 1: Write failing tests** in `metrics.test.ts`:
  - `"filterSmokeAlarm dismisses a pattern-less smoke-alarm match"`: outcome `{clipId:"m", ruleId:"smoke-alarm", label:false, result: ok match:true confidence:0.99}` with `patternOf = () => null` → its result has `match: false`, `note` containing `"no alarm pattern"`; `scoreRun` gives `fp: 0, tn: 1`.
  - `"keeps a smoke-alarm match with T3"`: same with `patternOf = () => "t3"` → unchanged.
  - `"leaves errors and other rules alone"`: an `ok:false` smoke-alarm result and an `ok:true match:true` baby-crying result with `patternOf = () => null` → both deep-equal to the input.
  - In `media.test.ts` (if it runs in a browser-like env; otherwise skip this case and cover by the Task 4 run): `decodeAudioPcm` output length ≈ duration × 16000.
- [ ] **Step 2: Run** `npm --prefix web run test:harness` — FAIL (not defined).
- [ ] **Step 3: Implement** both functions as in Interfaces. `filterSmokeAlarm` returns new objects; it touches only `ruleId === "smoke-alarm"` results with `ok && match`.
- [ ] **Step 4: Run** `npm --prefix web run test:harness` — PASS.
- [ ] **Step 5: Commit** `feat(P47): harness filters smoke-alarm matches without a beep pattern`.

### Task 4: Wire the filter into the harness report and verify

**Files:**
- Modify: `tools/harness/src/main.ts` (and `metrics.ts` `toMarkdown` if the filtered rows need a label)

**Interfaces:**
- Consumes: `decodeAudioPcm`, `filterSmokeAlarm`, `scoreRun`, `toMarkdown` (Task 3).

- [ ] **Step 1: Wire it.** Before scoring, for each audio clip in the run compute `detectAlarmPattern(await decodeAudioPcm(file), 16000)` once, cached in a `Map<clipId, AlarmPattern>`. Score both `rows` (raw) and `filterSmokeAlarm(rows, id => map.get(id) ?? null)` (filtered). The report shows the raw table as today and a second line or table for `smoke-alarm (filtered)` precision/recall; each audio clip row or the per-clip list shows its pattern (`t3`/`t4`/`-`). Decode failure for a clip → pattern `null` and a visible warning (never silently drop the clip).
- [ ] **Step 2: Run** `npm --prefix web run test:harness` and `npm --prefix web test` — PASS.
- [ ] **Step 3: Live check.** Run the harness for the audio rules on the quota project (`npm --prefix web run harness:quota`, audio rules, 1 repeat) — this uses quota (cost stays on the free project). Expected: smoke-alarm filtered recall 100%, microwave-beeps and kettle-whistle not counted as smoke-alarm matches. Record the raw and filtered numbers. If the run cannot be driven from this session (browser needed), ask the owner with "Done / Not now".
- [ ] **Step 4: Commit** `feat(P47): harness report shows smoke-alarm filtered by the beep pattern`.
