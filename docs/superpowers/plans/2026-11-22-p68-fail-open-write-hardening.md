# P68 Fail-open write hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close P62's four deferred minors around `cloudSkipped`.

**Architecture:** There is no control-flow change. Add a router test for the existing outer-catch retry, a doc comment, a `??` fallback in `decisionPath`, and one rules condition.

**Tech Stack:** TypeScript, Vitest, Firestore rules (emulator, `@firebase/rules-unit-testing`).

**Spec:** `docs/superpowers/specs/2026-11-22-p68-fail-open-write-hardening-design.md`

## Global Constraints

- Fallback wording for an unknown value: "cloud skipped".
- Develop against the emulators. The rules deploy to `hearthguard-2026` only with the owner's OK. No hosting deploy.

## Review Focus

- A refused capped write must not emit the alert twice or zero times (Task 1 asserts exactly once).
- A verdict write with `cloudSkipped: null` must stay allowed (Task 3 asserts it).
- The rule change must not break the existing P62 skip write without a verdict (the existing test still passes).

---

### Task 1: Router retry test + doc comment

**Files:** Test: `web/src/inference/router/router.test.ts` (after "daily call cap reached → fail open without a cloud call"). Modify: `web/src/rules/eventsRepo.ts:81-83`.

- [ ] Test `"a refused capped write is retried without the stop and still alerts once (P68)"`: same setup as the cap test (calls: 500). `failOpenEvent.mockRejectedValueOnce(new Error("permission-denied"))`, then `onConfirmed(cb)`, fire. Assert: `failOpenEvent` called twice; `mock.calls[0][2] === "limit"`; `mock.calls[1][2]` is undefined; `mock.calls[1][1] === mock.calls[0][1]` (same alert text); `cb` called once; `verifyVisual` not called.
- [ ] Run `npm --prefix web test -- router.test` → PASS. The behavior already exists; the test pins it down.
- [ ] Doc comment: covers the cloud not answering, and, with `stop`, the daily cap or the owner's pause keeping the cloud from being asked. If the rules refuse the stop, the router's catch retries without it.
- [ ] Commit.

### Task 2: decisionPath fallback

**Files:** `web/src/ui/hub/decisionPath.ts`, `web/src/ui/hub/decisionPath.test.ts`.

- [ ] Test `"an unknown cloudSkipped value reads 'cloud skipped' (P68)"`: `event({ cloud: null, status: "confirmed", cloudSkipped: "later" as never })` → `{ kind: "skipped", text: "on-device → cloud skipped, alert sent anyway" }`. Run → FAIL ("undefined").
- [ ] `SKIPPED[e.cloudSkipped] ?? "cloud skipped"`. Run → PASS. Commit.

### Task 3: Rules refuse a verdict plus a skip reason

**Files:** `firestore.rules` (`isPrimaryEventUpdate`, plus the header comment near line 92), `web/test/firestore.rules.test.ts`.

- [ ] Test `"refuses a cloud verdict and cloudSkipped in one write (P68)"`: create `event()`. `assertFails(updateDoc({ cloud, status: "confirmed", alertText: "Fire", cloudSkipped: "limit" }))`, then `assertSucceeds(updateDoc({ cloud, status: "confirmed", alertText: "Fire", cloudSkipped: null }))`. Run `npm --prefix web run test:rules` → the first assertion FAILS.
- [ ] In the `cloudSkipped` branch, add `&& (request.resource.data.cloudSkipped == null || request.resource.data.get("cloud", null) == null)`. Update the header comment. Run `test:rules` → all pass. Commit.

### Task 4: Full verification

- [ ] `npm --prefix web test`, `npm --prefix web run test:rules`, `npx --prefix web tsc --noEmit -p web`: all green.
