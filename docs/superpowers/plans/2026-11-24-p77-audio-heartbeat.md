# P77 Audio Heartbeat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mics with a custom audio rule ask the cloud every 10 minutes with their most active 5 s, so steady ambient sound (birdsong) reaches the cloud without a level trigger.

**Architecture:** The trigger engine emits an audio event with `reason: "heartbeat"` when `audioHeartbeatSec` has passed since its last audio event (driven by PCM time, no timers); its clip is the most active 5 s of the PCM ring. `AudioCoordinator` asks only the mic's custom audio rules on a heartbeat and skips it past half the daily call cap. The harness and `livecap.score` treat custom audio rules on an untriggered clip as asked by the heartbeat.

**Tech Stack:** TypeScript, Vitest (web, harness), Python 3 unittest (livecap).

**Spec:** `docs/superpowers/specs/2026-11-24-p77-audio-heartbeat-design.md`

## Global Constraints

- Interval `audioHeartbeatSec: 600` in `web/src/triggers/defaults.ts`.
- Heartbeat clip length = `clipBeforeMs + clipAfterMs` (5 s), from the 12 s PCM ring.
- Built-in audio rules are never in a heartbeat call (`isBuiltinId` / `BUILTIN_IDS` in `web/src/rules/builtins.ts`).
- Heartbeat skipped once used calls ≥ `capLimits().dailyCalls / 2`; decision `outcome: "skipped"`, `reason: "heartbeat budget"`.
- Heartbeat decisions that make a call carry `reason: "heartbeat"` unless a failure reason replaces it.
- No new UI. Triggers stay plain signal processing.
- Already in the item's worktree: no new worktree. At finishing, run `/pick done P77` first. Ask choices and approvals with `AskUserQuestion`.

## Review Focus

- A muted or dead mic (ring all zeros or below −70 dBFS) makes no heartbeat calls → Task 1 test `no heartbeat when the ring is silent`.
- A heartbeat before the ring holds 5 s gives a shorter clip, never a throw → Task 1 test `active clip shorter than 5 s at start`.
- A custom audio rule scoped to another mic does not make this mic heartbeat-call → Task 2 test `custom rule on another mic makes no call`.
- Cloud paused or at the cap: the heartbeat goes through `tryCall` and logs skipped like a level event → Task 2 test `paused cloud skips the heartbeat`.
- A heartbeat must not start an escalation video clip every 10 min → Task 2 router test `heartbeat does not start a clip`.

---

### Task 1: Engine heartbeat event and active clip

**Files:**
- Modify: `web/src/triggers/defaults.ts` (add `audioHeartbeatSec: 600`, `heartbeatSilenceDbfs: -70`, tuning note "P77")
- Modify: `web/src/triggers/engine.ts`, `web/src/triggers/pipeline.ts`, `web/src/triggers/README.md`
- Test: `web/src/triggers/engine.test.ts`, `web/src/triggers/pipeline.test.ts`

**Interfaces:**
- Produces: `AudioEngineEvent.reason` and `AudioTriggerEvent.reason` gain `"heartbeat"`. `TriggerEngine.activeClip(at: number): Blob | null` — WAV of the 5 s window of `[at − pcmRingSec, at]` with the highest RMS (50 ms steps), clamped to what the ring holds; null when the ring is empty. Pipeline sets `clip: () => engine.activeClip(ev.at) ?? reject(new Error("no audio"))` for heartbeat events, `engine.clip(ev.at)` otherwise.

- [ ] **Step 1: Write failing tests** in `engine.test.ts`:
  - `emits a heartbeat after audioHeartbeatSec with no level event`: config `audioHeartbeatSec: 20`, 41 s of steady −30 dBFS noise in 20 ms blocks → heartbeat events at ≈20 s and ≈40 s (± 0.1 s), and no spike/sustained events after warm-up.
  - `a level event resets the heartbeat`: with `audioHeartbeatSec: 20`, a spike at 15 s → next heartbeat at ≈35 s, not 20 s.
  - `no heartbeat when the ring is silent`: 41 s of zeros (and of −80 dBFS noise) → no heartbeat events; the timer still restarts, so a later loud-enough steady sound gets one within the interval.
  - `active clip picks the loudest 5 s`: 12 s ring with a burst at 2–3 s and silence elsewhere → decoded clip (`encodeWav` header 44 bytes) is 5 s and contains the burst.
  - `active clip shorter than 5 s at start`: 2 s of audio → clip of ≈2 s, no throw; empty engine → null.
- [ ] **Step 2: Run** `npm --prefix web test -- src/triggers` — expect the new tests to FAIL.
- [ ] **Step 3: Implement** in `engine.ts`: track `lastAudioEventAt` (init at first `pushPcm` window); after `analyse` per window, if no event and `at − lastAudioEventAt ≥ audioHeartbeatSec·1000`, reset the timer and emit `{ reason: "heartbeat", at, levelDbfs, floorDbfs, alarmPattern: null }` only when the active window's RMS ≥ `heartbeatSilenceDbfs`. Every emitted event resets `lastAudioEventAt`. `activeClip` uses `PcmRing.window` + `rmsDbfs`. Pipeline: pick `clip` by reason. README: one line under "Use from the router" for `reason: "heartbeat"`.
- [ ] **Step 4: Run** `npm --prefix web test -- src/triggers` — PASS; then full `npm --prefix web test` — PASS (no existing trigger test changes behaviour, since 600 s exceeds every fixture).
- [ ] **Step 5: Commit** `feat(P77): trigger engine audio heartbeat with the most active 5 s`.

### Task 2: Router asks only custom rules on a heartbeat, within half the cap

**Files:**
- Modify: `web/src/inference/router/audio.ts`, `web/src/inference/router/router.ts`
- Test: `web/src/inference/router/audio.test.ts`, `web/src/inference/router/router.test.ts`

**Interfaces:**
- Consumes: `AudioTriggerEvent.reason === "heartbeat"` (Task 1).
- Produces: `AudioDeps.callsUsed: (at: number) => number` (router: `caps.counts(at).calls`); `export const HEARTBEAT_BUDGET_SHARE = 0.5` in `audio.ts`.

- [ ] **Step 1: Write failing tests** in `audio.test.ts` (use a custom audio rule `{ id: "birdsong", modality: "audio", ... }` built like the file's other custom-rule fixtures, or the shape in `web/src/rules/model.ts`):
  - `heartbeat asks only custom audio rules`: rules = BUILTINS + birdsong; heartbeat event → classify called once with rule ids `["birdsong"]`; decision `reason: "heartbeat"`.
  - `heartbeat with only built-in audio rules makes no call and no log`.
  - `custom rule on another mic makes no call` (rule scoped to `mic2`).
  - `heartbeat budget`: `callsUsed` returns 250 with `dailyCalls` 500 → no classify; decision `outcome: "skipped"`, `reason: "heartbeat budget"`; 249 → one call.
  - `paused cloud skips the heartbeat`: `tryCall` false, `stop` "paused" → skipped with `STOP_REASON.paused`.
  - `cooling custom rule is left out of the heartbeat` (P57 path).
  - `heartbeat match writes the event` (birdsong matches → `writes` = `["birdsong"]`).
- [ ] **Step 2: Run** `npm --prefix web test -- src/inference/router/audio` — FAIL.
- [ ] **Step 3: Implement** in `AudioCoordinator.handle`: for a heartbeat, `mine` = audio rules for the source minus `isBuiltinId`; empty → return; budget check `callsUsed(now) >= capLimits().dailyCalls * HEARTBEAT_BUDGET_SHARE` → log skipped; the decision base gets `reason: "heartbeat"` (failure reasons override). Router: pass `callsUsed`, and skip `startClip` when `e.reason === "heartbeat"`.
- [ ] **Step 4: Add router test** `heartbeat does not start a clip` in `router.test.ts` next to the existing audio-escalation clip test: a heartbeat audio event on a video+audio source with an escalating custom audio rule → `startClip` (the clip recorder dep) not called.
- [ ] **Step 5: Run** `npm --prefix web test` — PASS. Commit `feat(P77): heartbeat asks custom audio rules only, within half the daily cap`.

### Task 3: Harness and offline rescore model the heartbeat

**Files:**
- Modify: `tools/harness/src/metrics.ts` (`appDecision`), `tools/harness/README.md`
- Modify: `tools/livecap/livecap/score.py` (`decide`, `main`), `tools/livecap/test_score.py`
- Test: `tools/harness/src/metrics.test.ts`

**Interfaces:**
- Produces: `appDecision(o, threshold)`: an untriggered gate dismisses only built-in rules (`isBuiltinId(o.ruleId)`); custom audio rules fall through to `decide` (heartbeat asked, window = the clip's loudest region the harness already sends). `score.decide(row, threshold, heartbeat_rules: set[str] = frozenset())`; `main` reads `<liveclips>/custom-rules.json` ids as `heartbeat_rules` unless `--no-heartbeat` is given.

- [ ] **Step 1: Failing tests:** `metrics.test.ts` — `untriggered custom audio rule is scored (heartbeat)` (gate `{triggered:false}`, ruleId `birdsong`, match true → `confirmed`) and `untriggered built-in stays dismissed` (`baby-crying`). `test_score.py` — `test_heartbeat_rule_ignores_untriggered_gate` and the existing gate test still passes with an empty set.
- [ ] **Step 2: Run** `npm --prefix web run test:harness` and `python3 -m unittest discover -s tools/livecap -p 'test_*.py'` — FAIL.
- [ ] **Step 3: Implement** both; README "Sweep"/app column note: P77 heartbeat.
- [ ] **Step 4: Run** both suites — PASS. Rescore: `cd tools/livecap && python3 -m livecap.score ../../docs/evidence/runs/2026-11-23-p70-final-quota.json ../../docs/evidence/runs/2026-11-24-p70-owner-review.json ../harness/liveclips` → birdsong row TP 38 FP 14 FN 3 TN 14 (app = cloud); every visual row identical to the P70 Log table. Save the output for P77's Log.
- [ ] **Step 5: Commit** `feat(P77): harness and rescore count custom audio rules as heartbeat-asked`.
