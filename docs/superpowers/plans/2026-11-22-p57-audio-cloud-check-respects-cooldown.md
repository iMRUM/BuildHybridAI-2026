# P57 Audio cloud check respects cooldown Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An audio trigger asks the cloud only about audio rules not cooling down for that source, and makes no cloud call (no cap slot) when all are cooling.

**Architecture:** Add a non-recording peek `CooldownGate.cooling`; `AudioCoordinator.handle` filters rules with it before `tryCall`. `write()` keeps `allow` (records on write). Smoke-alarm hold code is untouched.

**Tech Stack:** TypeScript, Vitest (`npm --prefix web test`).

**Spec:** `docs/superpowers/specs/2026-11-22-p57-audio-cloud-check-respects-cooldown-design.md`

## Global Constraints

- No ML outside Firebase AI Logic; no new dependencies.
- The all-cooling decision: `{ kind: "audio", where: "cloud", outcome: "cooldown", ruleIds: <cooling ids>, reason: "cooling down", framesSent: 0, latencyMs: null }`. `stats.ts` already excludes `cooldown` from `cloud.audio`.
- Do not create another worktree. When reaching finishing, run `/pick done P57` first.

## Review Focus

1. Cooldown expiry exactly at the boundary (`at - prev === cooldownSec*1000`) → not cooling (matches `allow`'s `<`). Test in Task 1.
2. Alarm-pattern follow-up (same `at`) for an all-cooling trigger must not make a call. Test in Task 2.
3. A cooling trigger must not call `tryCall` (no cap slot). Test in Task 2.
4. A different source (another mic) is not affected by mic1's cooldown. Test in Task 2.
5. After cooldown expires, the next loop trigger reaches the cloud again. Test in Task 3 (router).

---

### Task 1: `CooldownGate.cooling`

**Files:** Modify `web/src/rules/cooldown.ts`; Test `web/src/rules/cooldown.test.ts`

**Interfaces:** Produces `cooling(rule: Pick<Rule,"id"|"cooldownSec">, sourceId: string, atMs: number): boolean` — true when a prior `allow` for the same rule+source recorded `prev` and `atMs - prev < cooldownSec*1000`. Records nothing.

- [ ] Tests: `cooling` false before any `allow`; true 10 s after `allow` with cooldownSec 30; false at exactly 30 000 ms; calling `cooling` never changes a later `allow` result; different sourceId → false.
- [ ] Run `npm --prefix web test -- cooldown` → FAIL; implement; → PASS; commit.

### Task 2: Pre-filter in `AudioCoordinator.handle`

**Files:** Modify `web/src/inference/router/audio.ts` (`handle`); Test `web/src/inference/router/audio.test.ts`

**Interfaces:** Consumes Task 1's `cooling`.

- [ ] Tests (new `describe("cooldown before the cloud (P57)")`):
  - "a looping sound while its only rule cools makes no cloud call": rules = baby-crying only; match → write at 1000; triggers at 7000, 13000, 19000 → `classify` called once total, `tryCall` (spy) called once, three `cooldown` decisions with `reason: "cooling down"` and `ruleIds: ["baby-crying"]`.
  - "asks only about rules not cooling": BUILTINS audio rules; baby-crying matches at 1000; next trigger → `classify` called with rules `["smoke-alarm"]`.
  - "an alarm-pattern follow-up for a cooling trigger makes no call": after cooldown starts, `handle(ev({at:7000}))` then `handle(ev({at:7000, alarmPattern:"t3"}))` → no extra classify.
  - "another mic is not held by mic1's cooldown": mic2 trigger → classify called.
  - "smoke-alarm hold still works while baby-crying cools": baby-crying cooling; smoke-alarm matches without pattern, follow-up pattern arrives → write `smoke-alarm`; and without follow-up → `rejected` "no alarm pattern".
- [ ] Run → FAIL. Implement: after `audioRules` empty check and entry creation, split into `cooling`/`asked` via `cooldown.cooling(r, source.id, e.at)`; if `asked` empty, log the all-cooling decision and return before `tryCall`; otherwise pass `asked` to the cap-skip log and `run`. Update the file's header comment with one line about P57.
- [ ] Run full `audio.test.ts` → PASS (existing "applies the cooldown to repeated matches" still passes); commit.

### Task 3: Router end-to-end

**Files:** Test `web/src/inference/router/router.test.ts` (in `describe("createRouter: audio")`)

- [ ] Test "a looping sound on one mic stops reaching the cloud while its rule cools (P57)": baby-crying-matching verifier (default setup); emit audio-event at now, flush; advance 10 s, emit again, flush → `classifyAudio` called once, one event written, `stats.snapshot().cloud.audio === 1`; advance past baby-crying's `cooldownSec` (read from BUILTINS), emit → `classifyAudio` called twice.
- [ ] Run → PASS (implementation from Task 2); run `npm --prefix web test` and `npm --prefix web run typecheck` (or `tsc -b` per package.json) → all green; commit.

### Task 4: Hub cost-ledger check

- [ ] On the dev hub (emulators), loop a demo sound on one mic with `?costlog=1`; after the first event, `hearthguardCost.summary().byKind.audio.calls` stops increasing during the cooldown. Record result in the item Log. If a live hub cannot be run in-session, say so and rely on Task 3.
