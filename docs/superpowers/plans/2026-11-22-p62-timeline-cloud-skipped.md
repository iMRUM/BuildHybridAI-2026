# P62 Timeline names why the cloud was skipped — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A fire confirm skipped by the daily cap or the owner's pause is saved with `cloudSkipped`, and the event timeline names the stop instead of "cloud didn't answer".

**Architecture:** The router passes the `CloudStop` it already computes into `failOpenEvent`, which writes `cloudSkipped`. Firestore rules accept the field only in the pending → confirmed write. `decisionPath` maps it to a new `skipped` path kind with an on-device badge.

**Tech Stack:** TypeScript, React, Vitest, Firestore rules + emulator (`@firebase/rules-unit-testing`).

**Spec:** `docs/superpowers/specs/2026-11-22-p62-timeline-cloud-skipped-design.md`

## Global Constraints

- Values: `cloudSkipped` is `"limit" | "paused"` (type `CloudStop` from `web/src/inference/router/cap.ts`).
- Copy (exact): `"on-device → cloud limit reached, alert sent anyway"`, `"on-device → cloud AI paused, alert sent anyway"`; the failure line stays `"on-device → cloud didn't answer, alert sent anyway"`.
- Rules deploy only to `hearthguard-2026`, only after merge, only with the owner's OK.

## Review Focus

- Events saved before P62 (no `cloudSkipped` key) must keep their current timeline text: covered in Task 3 (existing fail-open test stays).
- `cloudSkipped: null` on an event must behave as absent (rules accept, UI shows "didn't answer"): Task 2 rules test, Task 3 UI test.
- A second write trying to add `cloudSkipped` to an already-confirmed event must be refused: Task 2.
- A secondary member must not be able to set it: Task 2.
- The catch path (confirm throws) must not mark the event as skipped: Task 1 (existing test at router.test.ts ~1155 untouched; new assertion that undecided path has no stop).

---

### Task 1: Router and repo write `cloudSkipped`

**Files:**
- Modify: `web/src/rules/model.ts` (EventDoc), `web/src/rules/eventsRepo.ts:84`, `web/src/inference/router/router.ts:40,457-462`, `web/src/inference/router/firebaseRouter.ts:22`
- Test: `web/src/inference/router/router.test.ts`

**Interfaces:**
- Produces: `EventDoc.cloudSkipped?: CloudStop | null`; `failOpenEvent(db, hid, eventId, alertText, stop?: CloudStop): Promise<void>` writes `{ status: "confirmed", alertText, cloudSkipped: stop }` only when `stop` is given; router port `failOpenEvent(id: string, alertText: string, stop?: CloudStop): Promise<void>`.

- [ ] **Step 1:** In `router.test.ts`, make the fake `failOpenEvent` record `stop` when defined (`(id, alertText, stop) => failOpen.push({ id, alertText, ...(stop ? { stop } : {}) })`). Extend the cap test (~line 311) to `expect(t.failOpen[0]).toMatchObject({ stop: "limit" })`, the paused test (~326) to `{ stop: "paused" }`, and the undecided test (~282) keeps `toEqual` without `stop`.
- [ ] **Step 2:** Run `npx vitest run src/inference/router/router.test.ts` from `web/`; expect the two new assertions to FAIL.
- [ ] **Step 3:** Implement: the cap branch of `confirm` computes `const stop = cloudStop(caps, now()) ?? "limit"` once, uses it for the logged reason and passes it to `repos.failOpenEvent(id, localText, stop)`. Update the port type, `firebaseRouter.ts` pass-through, `eventsRepo.failOpenEvent`, and `EventDoc`.
- [ ] **Step 4:** Rerun; PASS. Run `npx tsc --noEmit -p .`; clean.
- [ ] **Step 5:** Commit `feat(P62): fail-open event records why the cloud was skipped`.

### Task 2: Firestore rules accept `cloudSkipped` only in the fail-open write

**Files:**
- Modify: `firestore.rules` (`isValidEvent`, `isValidNewEvent`, `isPrimaryEventUpdate`, header comment)
- Test: `web/test/firestore.rules.test.ts` (in `describe("events")`), `web/test/rules.emulator.test.ts` (`describe("fail-open (emulators)")`)

**Interfaces:**
- Consumes: Task 1's `failOpenEvent(..., stop)`.

- [ ] **Step 1:** Add test `it("lets a primary record why the cloud was skipped, only with pending → confirmed (P62)")`:
  - `setDoc(ref(), event())` then `assertSucceeds(updateDoc(ref(), { status: "confirmed", alertText: "Fire", cloudSkipped: "limit" }))`.
  - then `assertFails(updateDoc(ref(), { cloudSkipped: "paused" }))` (already confirmed).
  - On `e2` (fresh pending): `assertFails(updateDoc(.., { cloudSkipped: "limit" }))` (no status change), `assertFails(.., { status: "confirmed", cloudSkipped: "later" })`, `assertFails(.., { status: "dismissed", cloudSkipped: "limit" })`, `assertFails` by `sam()` with `{ status: "confirmed", cloudSkipped: "paused" }`, then `assertSucceeds(.., { status: "confirmed", cloudSkipped: null })`.
  - `assertFails(setDoc(ref(), event({ cloudSkipped: "limit" })))` at create (separate `it`).
  In `rules.emulator.test.ts`, add `it("records the stop with the fail-open write (P62)")`: `failOpenEvent(db, hid, id, "Fire", "paused")` resolves.
- [ ] **Step 2:** `npm --prefix web run test:rules`; new cases FAIL.
- [ ] **Step 3:** Rules: add `"cloudSkipped"` to the optional list in `isValidEvent` with `(!("cloudSkipped" in d) || d.cloudSkipped == null || d.cloudSkipped in ["limit", "paused"])`; `isValidNewEvent` adds `!("cloudSkipped" in d)`; `isPrimaryEventUpdate` adds `"cloudSkipped"` to `hasOnly` and `(!keys.hasAny(["cloudSkipped"]) || (resource.data.get("cloudSkipped", null) == null && resource.data.status == "pending" && request.resource.data.status == "confirmed"))`. Update the header comment.
- [ ] **Step 4:** `npm --prefix web run test:rules`; all PASS.
- [ ] **Step 5:** Commit `feat(P62): rules allow cloudSkipped in the fail-open write`.

### Task 3: Timeline and no-router tile name the stop

**Files:**
- Modify: `web/src/ui/hub/decisionPath.ts`, `web/src/ui/hub/verdict.ts` (`PATH_BADGE`), `web/src/ui/hub/EventTimeline.tsx` (`DETAILED`)
- Test: `web/src/ui/hub/decisionPath.test.ts`, `web/src/ui/hub/verdict.test.ts`, `web/src/ui/hub/components.test.tsx`

**Interfaces:**
- Consumes: `EventDoc.cloudSkipped`.
- Produces: `PathKind` gains `"skipped"`; `PATH_BADGE.skipped = "on-device"`.

- [ ] **Step 1:** Tests:
  - `decisionPath.test.ts`: a confirmed fire event with `confirmInCloud` rule, `cloud: null`, `cloudSkipped: "limit"` → `{ kind: "skipped", text: "on-device → cloud limit reached, alert sent anyway" }`; `"paused"` → `"on-device → cloud AI paused, alert sent anyway"`; `cloudSkipped: null` and absent → `kind: "fail-open"`, "cloud didn't answer" text.
  - `verdict.test.ts`: `tileVerdict(source, null, [skippedEvent], rules).badge === "on-device"`; a fail-open event keeps `"cloud ?"`.
  - `components.test.tsx`: `EventTimeline` with a `cloudSkipped: "paused"` event shows "on-device → cloud AI paused, alert sent anyway" and no "Cloud didn't answer".
- [ ] **Step 2:** `npx vitest run src/ui/hub` from `web/`; new cases FAIL.
- [ ] **Step 3:** Implement: in `decisionPath`, before the `fail-open` return, when `e.cloudSkipped` is set (regardless of the rule, which may since be deleted) return `skipped` with text built from a `{ limit: "cloud limit reached", paused: "cloud AI paused" }` map; add the kind, `PATH_BADGE` entry and `DETAILED` entry.
- [ ] **Step 4:** `npm --prefix web test` all PASS; `npm --prefix web run build` ok.
- [ ] **Step 5:** Commit `feat(P62): timeline names a capped or paused cloud check`.
