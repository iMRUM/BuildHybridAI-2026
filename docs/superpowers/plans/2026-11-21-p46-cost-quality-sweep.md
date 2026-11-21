# P46 Cost/quality sweep Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A harness sweep mode that runs many cloud-verifier configs on the quota project and reports precision/recall (cloud alone and app) next to real $ per call and $ per correct verdict; then the sweep itself, the accuracy report and the owner's config choice.

**Architecture:** Pure, unit-tested modules in `tools/harness/src` (audio window via the app's `TriggerEngine`, run config and sweep parsing, metrics with cost and the app column, offline cascade, reference-sound wrapper), a thin DOM layer in `main.ts`/`index.html`, and two small additions to `web/src/inference/cloud` (thinking override, prompt v6 with a `source` field). Live runs happen on the quota project in Vite mode `quota`.

**Tech Stack:** TypeScript, Vite, Vitest, Firebase AI Logic (`firebase` 13.4, `firebase/ai`), Web Audio (`OfflineAudioContext`).

**Spec:** `docs/superpowers/specs/2026-11-21-p46-cost-quality-sweep-design.md`

## Global Constraints

- You are already in this item's isolated worktree (`.worktrees/P46`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P46` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- No call on the quota project after **Mon 2026-11-23 23:59 PT** (`2026-11-24T07:59:59Z`).
- Live Remote Config on `hearthguard-2026` changes only with the owner's OK.
- Prompts are append-only: never edit v1–v5; `LATEST_PROMPT_VERSION` stays 5 unless the owner accepts a change.
- P46 does not edit `web/src/triggers` (P47 owns it); importing from it is fine.
- Every call goes through Firebase AI Logic with App Check. No secrets in the repo.
- Keep rule: keep a change if (a) not more expensive and loses no correct clip on any rule (app column), or (b) ≤ 2x cost per call and gains ≥ 1 correct clip on some rule while losing none. A clip is correct for a rule when a strict majority of its repeats are correct.
- `npm --prefix web test` and `npm --prefix web run test:harness` pass after every task.
- Harness in a worktree: `HARNESS_ENV_DIR=/home/imry/Desktop/Imry/hackathons/BuildHybridAI-2026/web npm --prefix web run harness:quota`; the Chrome window must stay visible while it runs.

## Review Focus

1. The quota deadline passes in the middle of a sweep: the runner checks before **every call**, not only per config, and stops with a clear status.
2. The page reloads or crashes mid-sweep: finished configs survive in `localStorage`; the half-done config is not saved as if complete.
3. An audio clip that raises no trigger, or is shorter than the window: no crash; app column scores "no"; cloud column uses the fallback window.
4. An audio call that fails or returns an invalid reply: its cost is counted once (not per rule, not zero when usage was reported), tokens split evenly.
5. A config with a model missing from `pricing.ts`: that config is reported as an error and the sweep goes on to the next.

---

### Task 1: Thinking override and prompt v6 (`source` field)

**Files:**
- Modify: `web/src/inference/cloud/verifier.ts`, `web/src/inference/cloud/prompts.ts`, `web/src/inference/cloud/schema.ts`, `web/src/inference/cloud/index.ts`
- Test: `web/src/inference/cloud/verifier.test.ts`, `prompts.test.ts`, `schema.test.ts`

**Interfaces:**
- Produces:
  - `export type ThinkingMode = "auto" | "minimal" | "low" | "off"` (verifier.ts, re-exported from index.ts)
  - `thinkingLevelFor(model: string, mode: ThinkingMode = "auto"): string | undefined`: `auto` = today's behaviour; `minimal` → `ThinkingLevel.MINIMAL`; `low` → `ThinkingLevel.LOW`; `off` → `undefined` (no thinkingConfig sent).
  - `withThinkingFallback(model, run, mode: ThinkingMode = "auto")` (fallback retry unchanged).
  - `ModelCall` args gain `thinking?: ThinkingMode`; `firebaseModelCall` passes it to `withThinkingFallback`.
  - `createCloudVerifier(opts: { call; config; timeoutMs?; thinking?: ThinkingMode })` passes `thinking` on every call.
  - `CloudPrompt` gains optional `audioSource?: boolean`.
  - `audioSchema(ruleIds: string[], opts: { source?: boolean } = {})`: with `source`, adds `source: Schema.string()` and `propertyOrdering: ["source", "results"]`.
  - `CLOUD_PROMPTS[6]`: `visual = v1.visual`; audio = v5's audio text plus, before the JSON instructions, the line: `First fill "source": in a few words, what is making the sound (for example "microwave beeping", "adult shouting for help", "kettle whistling"). Then decide each rule from that source.`; `audioSource: true`. `LATEST_PROMPT_VERSION` stays 5.
  - `parseAudio` unchanged (ignores `source`).

- [ ] **Step 1: Write failing tests**
  - `thinkingLevelFor("gemini-3.5-flash-lite")` = MINIMAL; `("gemini-3.8-flash")` = LOW; `(m, "off")` = undefined; `(m, "low")` = LOW; `("gemini-3.8-flash", "minimal")` = MINIMAL.
  - verifier: a fake `ModelCall` records `thinking`; `createCloudVerifier({ ..., thinking: "off" })` → recorded `"off"`; default → `undefined`/`"auto"` passed through unchanged.
  - `audioSchema(["smoke-alarm"], { source: true })` has `properties.source` and `propertyOrdering` `["source","results"]`; without opts it equals today's schema.
  - `CLOUD_PROMPTS[6].audio(input)` contains `First fill "source"`; `CLOUD_PROMPTS[5].audio(input)` does not; `LATEST_PROMPT_VERSION === 5`.
  - verifier with prompt 6 sends a schema with `source` (fake call captures `schema`).
- [ ] **Step 2:** `npm --prefix web test -- src/inference/cloud` → FAIL.
- [ ] **Step 3:** Implement as in Interfaces; `classifyAudio` builds `audioSchema(ids, { source: prompt.audioSource })`.
- [ ] **Step 4:** `npm --prefix web test -- src/inference/cloud` → PASS; `npm --prefix web run test:harness` → PASS.
- [ ] **Step 5:** Commit `feat(P46): thinking override and cloud prompt v6 (sound source first)`.

### Task 2: App-faithful audio window

**Files:**
- Create: `tools/harness/src/audioWindow.ts`
- Test: `tools/harness/src/audioWindow.test.ts`

**Interfaces:**
- Consumes: `TriggerEngine`, `AlarmPattern`, `TRIGGER_DEFAULTS` from `web/src/triggers`; `encodeWav` from `web/src/triggers/pcmRing`; `ALARM_HOLD_MS` from `web/src/inference/router/audio`.
- Produces:
  - `export type AppAudioWindow = { samples: Float32Array; triggered: boolean; alarmPattern: AlarmPattern; rate: 16000 }`
  - `export async function appAudioWindow(clip: Float32Array, roomTone: Float32Array, beforeMs = 4000): Promise<AppAudioWindow>`
    - Signal = first 4 s of `roomTone` + `clip` + 2 s of near-silence (as `realClips.test.ts`), fed in 20 ms blocks to `new TriggerEngine(0, { clipBeforeMs: beforeMs })` with timestamps `(i + n) * 1000 / 16000`.
    - First event → `engine.clip(ev.at)`; decode the WAV back to samples is NOT needed: return the window by slicing the same signal `[at − beforeMs, at + clipAfterMs]` clamped (identical to the engine's ring window).
    - `alarmPattern` = first non-null `alarmPattern` among events with `at ∈ [first.at, first.at + ALARM_HOLD_MS]`, else `null`.
    - No event: `triggered: false`, window = `[s − beforeMs, s + 1000]` clamped, where `s` is the start of the loudest 1 s (RMS) of the signal.
  - `export function windowToClip(w: AppAudioWindow): AudioClip` → `{ mimeType: "audio/wav", data: base64(encodeWav(...)), durationMs: round(len / 16) }` (async if `Blob.arrayBuffer` is used; then `Promise<AudioClip>`).

- [ ] **Step 1: Write failing tests** (node environment; real clips via `decodeClip` from `web/src/triggers/clipFixtures`, `describe.skipIf(!hasFfmpeg)`):
  - `smoke-alarm-real-1.mp3` → `triggered: true`, `alarmPattern: "t3"`, `samples.length === 5 * 16000`.
  - `kettle-whistle.mp3` and `microwave-beeps.mp3` → `alarmPattern: null`.
  - `room-tone.mp3` → `triggered: false`, `samples.length === 5 * 16000`.
  - `help-shout-1.mp3` with `beforeMs = 2000` → `samples.length === 3 * 16000`.
  - synthetic (no ffmpeg needed): a 0.5 s clip of silence → no throw, `triggered: false`, length ≤ 5 s.
  - `windowToClip` → `mimeType "audio/wav"`, `durationMs 5000` for a 5 s window.
- [ ] **Step 2:** `npm --prefix web run test:harness` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm --prefix web run test:harness` → PASS.
- [ ] **Step 5:** Commit `feat(P46): harness audio window as the app records it`.

### Task 3: Media options (frames, JPEG size, 16 kHz decode)

**Files:**
- Modify: `tools/harness/src/media.ts`
- Test: `tools/harness/src/media.test.ts` (pure parts only)

**Interfaces:**
- Consumes: `appAudioWindow`, `windowToClip` (Task 2).
- Produces:
  - `export type FrameOpts = { count?: number; maxSide?: number; quality?: number }` (defaults: spec count, 640, 0.8)
  - `export function framePlan(spec: FrameSpec, count?: number): number[]` → seek times (s) of the **last** `count` frames of the spec (`count` clamped 1..spec.count).
  - `extractFrames(file, spec, opts?: FrameOpts)`: uses `framePlan`, `maxSide`, `quality`; images ignore `count`.
  - `export async function decode16k(file: string): Promise<Float32Array>` via `new OfflineAudioContext(1, 1, 16000).decodeAudioData` (Chrome resamples to the context rate).
  - `export async function loadAppAudio(file: string, beforeMs: number): Promise<{ clip: AudioClip; triggered: boolean; alarmPattern: AlarmPattern }>`; room tone = `decode16k("tools/harness/clips/audio/room-tone.mp3")`, cached in module scope.
  - Old `loadAudio` stays until Task 5 switches `main.ts` to `loadAppAudio`; Task 5 removes it.
- [ ] **Step 1: Failing tests:** `framePlan({startSec: 1, count: 5, spacingMs: 500})` = `[1, 1.5, 2, 2.5, 3]`; with `count 1` = `[3]`; `count 3` = `[2, 2.5, 3]`; `count 9` = all 5; `count 0` = `[3]`.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** `npm --prefix web run test:harness` PASS.
- [ ] **Step 5:** Commit `feat(P46): harness frame count, JPEG size and 16 kHz audio options`.

### Task 4: Run config, sweep parsing, metrics with cost and app column

**Files:**
- Create: `tools/harness/src/sweep.ts`, `tools/harness/src/sweep.test.ts`
- Modify: `tools/harness/src/metrics.ts`, `tools/harness/src/metrics.test.ts`, `tools/harness/src/plan.ts` (estimate uses config frames/audio length)

**Interfaces:**
- Produces (sweep.ts):
  - `export type RunConfig = { label: string; model: string; promptVersion: number; thinking: ThinkingMode; frames: number; jpegMaxSide: number; jpegQuality: number; audioBeforeMs: number; references: boolean; rules: string[]; repeats: number }`
  - `export const LIVE_CONFIG: RunConfig` = flash-lite, v5, `auto`, 5, 640, 0.8, 4000, false, all 8 rules, 3 repeats, label `"live"`.
  - `export function parseSweep(json: unknown, knownRules: string[], knownPrompts: number[]): { configs: RunConfig[]; errors: string[] }`: each entry is a partial override of `LIVE_CONFIG`; validates ranges (frames 1–5, jpegMaxSide 128–1600, quality 0.3–1, audioBeforeMs 1000–4000, repeats 1–3, thinking enum, known rules/prompts) and requires a unique `label`.
  - `export const PRESETS: Record<"baseline" | "price" | "accuracy" | "final", Partial<RunConfig>[]>` per spec §5.4 (price: thinking off / low, frames 1 / 3, jpeg 384 / 960, audioBeforeMs 2000; accuracy: prompt 6, prompt 6 + references, `gemini-3.8-flash` + prompt 6; final: one `LIVE_CONFIG` copy, edited before running). Price/accuracy entries use repeats 2.
  - `export const QUOTA_ENDS_MS = Date.parse("2026-11-24T07:59:59Z")`; `export function quotaOpen(nowMs: number): boolean`.
  - `export type ClipVerdict = Map<string /* rule */, Map<string /* clip */, boolean /* correct by strict majority */>>`; `export function clipVerdicts(outcomes: Outcome[], column, thresholdFor): ClipVerdict`.
  - `export function keepDecision(base: ClipVerdict, cand: ClipVerdict, costRatio: number): "keep" | "ask" | "drop"` (Global Constraints keep rule; gains/losses but cost ≤ 2x → `"ask"`; cost > 2x with any gain → `"ask"`; otherwise `"drop"`).
  - `export type SweepRecord = { config: RunConfig; date: string; complete: boolean; rows: Outcome[]; costUsd: number }`
  - `export function compareMarkdown(records: SweepRecord[], thresholdFor): string`: one row per config: label, macro P, macro R (app), worst-rule recall (app), $/visual call, $/audio call, $/correct (app), p50, keep vs first record.
- Modifies (metrics.ts):
  - `Outcome` gains `repeat: number; costUsd: number; inputTokens: number; outputTokens: number; gate?: { triggered: boolean; alarmPattern: AlarmPattern }`.
  - `export function appDecision(o: Outcome, threshold: number): "confirmed" | "rejected" | "undecided"`: audio with `gate.triggered === false` → `"rejected"`; `smoke-alarm` confirmed without `gate.alarmPattern` → `"rejected"`; else `decide(...)`.
  - `scoreRun(outcomes, thresholdFor, column: "cloud" | "app" = "cloud")`; `RuleStats` gains `inputTokens`, `outputTokens`, `costUsd`, `costPerCorrectUsd` (`costUsd / (tp + tn)`, null when 0).
  - `toMarkdown` gains columns `$`, `$/correct`.
- [ ] **Step 1: Failing tests:**
  - `parseSweep([{label:"a", frames: 3}], …)` → one config equal to `LIVE_CONFIG` but frames 3; `frames: 7` → error `a: frames must be 1–5`; duplicate label → error; unknown prompt 9 → error.
  - `quotaOpen(Date.parse("2026-11-24T07:59:58Z"))` true; `…08:00:00Z` false.
  - `appDecision`: smoke-alarm match 0.99 with `alarmPattern: null` → rejected; with `"t3"` → confirmed; baby-crying match with `triggered: false` → rejected; visual outcome unchanged.
  - `scoreRun(..., "app")` counts the microwave clip (cloud FP, no pattern) as TN; cloud column as FP.
  - cost: two rows from one audio call with `costUsd` 0.0005 each → rule `costUsd` sums; `costPerCorrectUsd` = cost/(tp+tn); all wrong → null.
  - `clipVerdicts`: 2 repeats split 1–1 → not correct; 2 of 3 → correct.
  - `keepDecision`: same verdicts, ratio 0.8 → keep; one clip gained, none lost, ratio 1.9 → keep; gained one, lost one → ask; ratio 2.5 with a gain → ask; no gain, ratio 1.2 → drop.
  - `compareMarkdown` of two records has a header row and two data rows, first row's keep cell is `base`.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** `npm --prefix web run test:harness` PASS.
- [ ] **Step 5:** Commit `feat(P46): run configs, sweep parsing, cost and app-column metrics`.

### Task 5: Sweep runner on the harness page

**Files:**
- Modify: `tools/harness/src/main.ts`, `tools/harness/index.html`, `tools/harness/README.md`
- Create: `tools/harness/src/sweepStore.ts`, `tools/harness/src/sweepStore.test.ts`

**Interfaces:**
- Consumes: Tasks 1–4; Task 7's `withReferences` once it exists (until then, `references: true` is rejected by `parseSweep` with "references not available yet").
- Produces:
  - `sweepStore.ts`: `createSweepStore(storage: Pick<Storage,"getItem"|"setItem"> | null, key = "hearthguard.p46.sweep")` with `list(): SweepRecord[]`, `save(r: SweepRecord): void` (replaces same label+date), `clear(): void`; unreadable JSON → empty list.
  - main.ts: `async function runConfig(cfg: RunConfig, onProgress: (msg: string) => void): Promise<SweepRecord>`; the existing single Run uses it with a config built from the form (new fields: thinking, frames, JPEG side, JPEG quality, audio before ms). Before **each call**: `if (onQuota && !quotaOpen(Date.now()))` stop, record `complete: false`, status "Quota closed at Mon 2026-11-23 23:59 PT". Audio cost and tokens are split evenly across the call's scored rows. A thrown `costUsd` (unknown model) ends that config as an error record and the sweep continues.
  - Sweep section in `index.html`: textarea (JSON list), preset buttons (`baseline`, `price`, `accuracy`, `final`) that fill the textarea, "Plan sweep" (shows configs, total calls, deadline), "Run sweep", "Stop", the comparison table (`compareMarkdown`), "Copy comparison", "Download sweep JSON", "Clear saved". Each finished config is saved through `sweepStore` with `complete: true`; a stopped one with `complete: false` and shown as "(partial)".
  - `window.__harness.sweep: { running: boolean; records: SweepRecord[] }` for automation.
- [ ] **Step 1: Failing tests (sweepStore):** save two records → `list()` length 2; save same label+date again → still 2; corrupt stored JSON → `[]`; `null` storage works in memory.
- [ ] **Step 2:** FAIL. **Step 3:** implement store, then main.ts/index.html.
- [ ] **Step 4:** `npm --prefix web run test:harness` PASS (typecheck covers main.ts).
- [ ] **Step 5: Live smoke on the quota (≤ 10 calls):** start `HARNESS_ENV_DIR=/home/imry/Desktop/Imry/hackathons/BuildHybridAI-2026/web npm --prefix web run harness:quota`, open `http://localhost:5180` in Chrome (Browser 1), run a sweep of two configs `[{label:"s1", rules:["smoke-alarm","baby-crying"], repeats:1}, {label:"s2", rules:["unattended-fire"], frames:1, repeats:1}]` limited by max calls. Expected: both records complete, real token counts > 0, `$` and `$/correct` filled, comparison table renders, reload keeps both records. Fix any issue found.
- [ ] **Step 6:** README: sweep section (how to run, presets, deadline guard, two columns). Commit `feat(P46): harness sweep mode`.

### Task 6: Offline handoff and model-per-rule

**Files:**
- Create: `tools/harness/src/cascade.ts`, `tools/harness/src/cascade.test.ts`
- Modify: `tools/harness/src/main.ts`, `tools/harness/index.html` (a "Simulate handoff" control under the comparison: pick cheap record, better record, band)

**Interfaces:**
- Consumes: `SweepRecord`, `Outcome` (Task 4).
- Produces:
  - `export function simulateHandoff(cheap: SweepRecord, better: SweepRecord, band: [number, number]): SweepRecord`: rows matched by `(clipId, ruleId, repeat)`; when the cheap row's result is ok and its confidence ∈ [lo, hi], or it is not ok, the better row's result is used. Cost of a call = cheap call cost + better call cost when any of that call's rows were handed off (audio calls hand off as a whole call). Label `"<cheap> → <better> [lo–hi]"`, `complete: cheap.complete && better.complete`.
  - `export function perRuleBest(records: SweepRecord[], thresholdFor): Record<string, string>`: rule → label of the record with the most app-correct clips, cheaper on ties.
  - `export function bandSweep(cheap, better, thresholdFor): { band: [number, number]; correct: number; costUsd: number }[]` for bands `[0.3,0.7]`, `[0.2,0.8]`, `[0.1,0.9]`, `[0,1]`.
- [ ] **Step 1: Failing tests:** cheap row confidence 0.5 in band [0.3,0.8] → better's result used and cost = both; 0.95 → cheap's kept, cost = cheap only; unmatched row in better → cheap kept; failed cheap row → handed off; audio call with one rule in band → whole call handed off (all its rules from better). `perRuleBest` tie → cheaper record.
- [ ] **Step 2:** FAIL. **Step 3:** implement and wire UI. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(P46): offline handoff and model-per-rule from saved runs`.

### Task 7: Example sounds (harness only)

**Files:**
- Create: `tools/harness/src/references.ts`, `tools/harness/src/references.test.ts`, `tools/harness/clips/reference/` (2–3 short WAV/MP3 files), `tools/harness/clips/reference/README.md`
- Modify: `tools/harness/clips/LICENSES.md`, `tools/harness/src/sweep.ts` (accept `references: true`), `tools/harness/src/main.ts`

**Interfaces:**
- Consumes: `ModelCall` (Task 1).
- Produces:
  - `export type Reference = { label: string; part: { inlineData: { mimeType: string; data: string } } }`
  - `export function withReferences(call: ModelCall, refs: Reference[]): ModelCall`: for calls whose parts are audio, prepends the reference parts and prefixes the prompt with `Reference sounds come first, in this order: 1) <label> … They are examples only. The LAST audio is the clip to judge.`; visual calls pass through unchanged.
  - `export async function loadReferences(): Promise<Reference[]>` from `tools/harness/clips/reference/` via `/repo` (extend the vite middleware allow-list only if needed; `tools/harness/clips` is already allowed).
- Reference clips: for the app column's weakest audio rules after Saturday's runs (default: a shout for help, a glass smash, a baby crying). CC0 sources not used by any manifest clip, or generated; each listed in `LICENSES.md`; never added to `manifest.json`; ≤ 2 s each, 16 kHz mono WAV.
- [ ] **Step 1: Failing tests:** fake call captures args: audio call → parts length = refs + 1, last part is the original clip, prompt starts with `Reference sounds come first`; visual call (image parts) → unchanged. A test that no reference file path appears in `clips/manifest.json`.
- [ ] **Step 2:** FAIL. **Step 3:** implement, add clips and licences. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(P46): harness-only example sounds`.

### Task 8: Run the sweep on the quota project

Operational task; no code unless a run exposes a bug (then fix with a test, commit, re-run the affected config). Chrome window stays visible throughout.

- [ ] **Step 1: Prices:** check https://ai.google.dev/gemini-api/docs/pricing for `gemini-3.5-flash-lite` and `gemini-3.8-flash`; update `pricing.ts` and `PRICES_CHECKED` if they changed; commit.
- [ ] **Step 2: Baseline:** preset `baseline` (live config, 3 repeats, all rules). Record the comparison table and real tokens per call in the item Log.
- [ ] **Step 3: Price settings:** preset `price`; apply the keep rule one setting at a time from the current best; re-run a combined best config if two kept changes interact (frames + JPEG). Log the table.
- [ ] **Step 4: Accuracy:** preset `accuracy` built on the current best; then Simulate handoff (flash-lite best → 3.8-flash + v6) with `bandSweep`, and `perRuleBest`. Log the tables. Changes over 2x or with losses: list for the owner, do not carry forward.
- [ ] **Step 5: Final:** best config, 3 repeats, on master's clips (merge master first: `git merge --no-edit master`, to pick up P45 clips). Plus one on-device run (Where: on-device, visual rules). Download both JSONs to `docs/evidence/runs/` (raw results, no secrets). Log.
- [ ] **Step 6:** Commit `docs(P46): sweep results`.

### Task 9: Accuracy report, recommendation, ship

**Files:**
- Create: `docs/evidence/accuracy.md`
- Modify (only if the owner accepts a change): `remoteconfig.template.json`, `web/src/inference/cloud/prompts.ts` (`LATEST_PROMPT_VERSION`), `web/src/inference/cloud/verifier.ts` (`thinkingLevelFor` default), `web/src/inference/cloud/config.ts`
- Modify: `docs/queue/items/P46-cost-quality-sweep-round-2.md` (Log), `docs/queue/knowledge-log.md`

- [ ] **Step 1:** Write `accuracy.md` per spec §5.6: date, clip counts per rule, final config, per-rule table (on-device P/R for visual rules, cloud-alone P/R, app P/R, $ per call, p50), "how measured", known misses, "n too small" where a rule has < 3 positives or < 3 negatives.
- [ ] **Step 2:** Recommendation to the owner (`AskUserQuestion`), table with the live config first. Capture settings that win (frames, JPEG, clip length) are listed as follow-up for after P47 merges, not changed here.
- [ ] **Step 3 (if accepted):** update code defaults and template; `npm --prefix web test` and `npm --prefix web run test:harness` pass; commit. Deploy hosting, then Remote Config, only with the owner's OK; verify the hosted bundle contains the change and the harness against `hearthguard-2026` reads the new Remote Config.
- [ ] **Step 4:** `/pick done P46`.
