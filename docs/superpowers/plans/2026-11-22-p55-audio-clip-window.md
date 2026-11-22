# P55 Audio Clip Window 2 s + 3 s Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The hub records and sends a 5 s audio clip of [trigger − 2 s, trigger + 3 s] instead of [trigger − 4 s, trigger + 1 s], with the router, harness, docs and hosted app in step.

**Architecture:** Two defaults in `web/src/triggers/defaults.ts` drive the engine's clip window; the router's `durationMs` is derived from the same defaults. The harness's `LIVE_CONFIG` mirrors them. Then a quota-project harness run, the accuracy doc, and a Hosting deploy.

**Tech Stack:** TypeScript, Vite + React, Vitest, Firebase Hosting / AI Logic.

**Spec:** `docs/superpowers/specs/2026-11-22-p55-audio-clip-window-design.md`

## Global Constraints

- `clipBeforeMs` 2000, `clipAfterMs` 3000. `pcmRingSec` stays 12. `ALARM_HOLD_MS` stays 6000.
- Model and prompt stay `gemini-3.5-flash-lite`, prompt v5.
- Heavy harness runs on the quota project `fbailogic26vrt-3058` only until Mon 2026-11-23 23:59 PT; the judged app is `hearthguard-2026`.
- You are already in this item's isolated worktree. Do not create another worktree.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P55` first.

## Review Focus

1. A cloud smoke-alarm verdict arriving after the 3 s tail (~trigger + 5 s) with the beep pattern arriving between trigger + 5 s and + 6 s → accepted (Task 1 test).
2. A slow cloud verdict after trigger + 6 s with the pattern heard earlier → accepted at once; with no pattern → rejected (Task 1 test).
3. A late alarm-pattern follow-up (≤ 6 s after the trigger) asking for its clip → resolves, not "clip expired" (existing engine test, still passing).
4. A source stopped during the 3 s tail → `dispose()` gives a shorter clip (existing test, still passing).
5. The prompt's "about N seconds long" says 5 (Task 1 test on `durationMs`).

---

### Task 1: App window, router duration, tests, comments

**Files:**
- Modify: `web/src/triggers/defaults.ts` (values, ring comment, P55 note in header)
- Modify: `web/src/triggers/engine.ts:109` (doc comment), `web/src/triggers/pipeline.ts:31` (doc comment), `web/src/triggers/README.md:25`
- Modify: `web/src/inference/router/audio.ts` (`CLIP_MS`)
- Test: `web/src/triggers/engine.test.ts`, `web/src/inference/router/audio.test.ts`

**Interfaces:**
- Produces: `TRIGGER_DEFAULTS.clipBeforeMs === 2000`, `TRIGGER_DEFAULTS.clipAfterMs === 3000`; `audio.ts` sends `durationMs: TRIGGER_DEFAULTS.clipBeforeMs + TRIGGER_DEFAULTS.clipAfterMs`.

- [ ] **Step 1: Update the engine test** `clip() waits for the 1 s tail, then gives a 5 s WAV` → rename `clip() waits for the 3 s tail, then gives a 5 s WAV`: after the event, feed `room(1.2)` and assert the blob is still `null`; then feed 2 s more and assert `type` `audio/wav` and `size === 44 + 5 * RATE * 2`. Add `expect(TRIGGER_DEFAULTS).toMatchObject({ clipBeforeMs: 2000, clipAfterMs: 3000 })`.
- [ ] **Step 2: Add router tests** in `audio.test.ts` (use a `clip` that resolves only when the test calls a resolver, and set `now` before resolving):
  - `sends the 5 s clip duration`: `classify` input `clip.durationMs === 5000`.
  - `accepts a smoke-alarm verdict that lands after the 3 s tail when the pattern follows before the hold ends`: verdict at now 6000 (trigger 1000), follow-up t3 at 6500 → `writes` `["smoke-alarm"]`.
  - `rejects it when no pattern comes by trigger + 6 s`: verdict at 6000, `advance(7000)` → no write, a `rejected` / `no alarm pattern` log.
  - `a slow verdict after the hold accepts a pattern heard earlier and rejects without one`: follow-up t3 at 5000, verdict at 8000 → write; separately no follow-up, verdict at 8000, `advance(8000)` → rejected.
- [ ] **Step 3: Run** `npm --prefix web test -- --run src/triggers/engine.test.ts src/inference/router/audio.test.ts`. Expected: the engine tail test fails (resolves at 1.2 s); router hold tests may already pass (they pin behaviour).
- [ ] **Step 4: Implement**: defaults 2000/3000; ring comment "a 6 s-late alarm-pattern follow-up still finds [at − 2 s, at + 3 s] (8 s back)"; header note "P55 (2026-11-22): clip 4 s + 1 s → 2 s + 3 s (P46 sweep, owner)"; `audio.ts` `const CLIP_MS = TRIGGER_DEFAULTS.clipBeforeMs + TRIGGER_DEFAULTS.clipAfterMs;` (import from `../../triggers/defaults`); the three "[at − 4 s, at + 1 s]" comments → "[at − 2 s, at + 3 s]" (pipeline: "rejects ~9 s later").
- [ ] **Step 5: Run** the same tests, then `npm --prefix web test -- --run` and `npm --prefix web run typecheck` (or `npx tsc -b` if no script). Expected: all pass.
- [ ] **Step 6: Commit** `feat(P55): audio clip window 2 s before + 3 s after the trigger`.

### Task 2: Harness mirrors the app

**Files:**
- Modify: `tools/harness/src/sweep.ts` (`LIVE_CONFIG` 2000/3000, field comments), `tools/harness/src/main.ts` (single-run default `audioBeforeMs` 2000, `audioAfterMs` 3000), `tools/harness/README.md:30-31`, and the `audioBeforeMs` input's default value in the harness HTML.
- Test: existing harness tests (`grep -rl LIVE_CONFIG tools/harness/src`).

- [ ] **Step 1:** Update any harness test that pins `LIVE_CONFIG.audioBeforeMs` 4000; add an assertion `LIVE_CONFIG` has `audioBeforeMs: 2000, audioAfterMs: 3000`.
- [ ] **Step 2:** Run the harness tests; expect failure, implement, rerun; expect pass. README: "`audioAfterMs` (audio after the trigger)", window `[trigger − audioBeforeMs, trigger + audioAfterMs]`, live 2 s + 3 s.
- [ ] **Step 3: Commit** `chore(P55): harness live config uses the 2 s + 3 s window`.

### Task 3: Quota run, accuracy doc, deploy

- [ ] **Step 1:** Run the harness on the quota project (`npm --prefix web run harness:quota`, in Chrome per `docs/firebase.md` "Quota project"): `final` preset with `rules` = audio rules, 3 repeats. Save raw results under `docs/evidence/runs/` as the P46 runs are. If the quota has closed, run on the main project within budget.
- [ ] **Step 2:** `docs/evidence/accuracy.md`: "What the app ships" audio line = 2 s before + 3 s after; per-rule audio rows show the shipped window's numbers (keep the 4 s + 1 s numbers as the previous window); known misses updated from the new run.
- [ ] **Step 3:** Commit `docs(P55): accuracy report shows the shipped 2 s + 3 s window`.
- [ ] **Step 4:** Build and deploy Hosting to `hearthguard-2026` (the repo's usual deploy command, as in earlier items' logs); open the hosted app and confirm it loads and an audio trigger produces a cloud audio decision. Log the result in the item.
