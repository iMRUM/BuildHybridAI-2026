# P59 Digest Escalation Reached Nobody Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The away digest and Ask-your-home no longer report an escalation that reached nobody as "escalated", and the digest's first sentence counts such escalations.

**Architecture:** One helper, `escalationOutcome`, in `web/src/inference/text/compact.ts`, decides "escalated" / "unreached" / null from `escalationResult` (falling back to `escalatedAt` for events from before P52). Status words, `LogHeader` counts and `renderDigest` (`pick.ts`) all use it.

**Tech Stack:** TypeScript, Vitest (web/).

**Spec:** `docs/superpowers/specs/2026-11-22-p59-digest-escalation-reached-nobody-design.md`

## Global Constraints

- Unreached status words: exactly `couldn't reach backup contacts`. Escalated status words stay `escalated to backup contacts`.
- Model text header: `Escalated to backup contacts: N. Couldn't reach backup contacts: M. Not acknowledged: K.`; the middle sentence appears only when M > 0.
- Digest first sentence clause, only when M > 0, placed before the final period: `; 1 alert couldn't reach your backup contacts` / `; 2 alerts couldn't reach your backup contacts`.
- No prompt or backend changes. Counts include real events only, never false alarms.

## Review Focus

- `failed` with `escalatedAt: null` (abandonEscalation): must read unreached and be counted (Task 1 test).
- An event from before P52 (`escalatedAt` set, `escalationResult` undefined): wording and count unchanged (Task 1 test).
- `escalationResult: null` explicitly, with `escalatedAt` set: treat like absent, i.e. escalated (Task 1 test).
- An unreached false alarm (dismissed or marked by the owner): not counted in `unreached` (Task 1 test).
- An all-acknowledged digest with an unreached event: still names the unreached clause (Task 2 test).

---

### Task 1: Outcome helper, status words and header counts

**Files:**
- Modify: `web/src/inference/text/compact.ts`
- Modify: `web/src/inference/text/fixtures.ts` (`EventSpec` gains optional `escalationResult?: EscalationResult`; `eventFromSpec` copies it when present)
- Test: `web/src/inference/text/compact.test.ts` (existing `header` `toEqual` expectations gain `unreached: 0`)

**Interfaces:**
- Produces: `export function escalationOutcome(e: EventDoc): "escalated" | "unreached" | null`; `LogHeader.unreached: number`.

- [ ] **Step 1: Write failing tests** in `compact.test.ts`, `describe("escalation outcome (P59)")`:
  - `escalationOutcome` → `"escalated"` for `{escalationResult: "sent"}`, for `{escalatedAt: set, escalationResult: undefined}`, and for `{escalatedAt: set, escalationResult: null}`; `"unreached"` for `no-devices` with `escalatedAt` set and for `failed` with `escalatedAt: null`; `null` when neither is set.
  - `eventStatusWords` for no-devices and for failed: contains `couldn't reach backup contacts`, not `escalated to backup contacts`.
  - `compactLog` over [sent, no-devices, failed-without-escalatedAt, pre-P52, no-devices false alarm]: `header.escalated === 2`, `header.unreached === 2`; text contains `Escalated to backup contacts: 2. Couldn't reach backup contacts: 2.`
  - With no unreached events the text does not contain `Couldn't reach`.
- [ ] **Step 2: Run** `cd web && npx vitest run src/inference/text/compact.test.ts`. Expected: FAIL (`escalationOutcome` is not exported).
- [ ] **Step 3: Implement** the helper, use it in `eventStatusWords` and the counting loop, add `unreached` to `LogHeader` and the header text according to Global Constraints.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(P59): digest log reads escalationResult`.

### Task 2: Digest first sentence counts unreached

**Files:**
- Modify: `web/src/inference/text/pick.ts` (`renderDigest` totals)
- Test: `web/src/inference/text/pick.test.ts`

**Interfaces:**
- Consumes: `LogHeader.unreached` (Task 1), `eventFromSpec(..., { escalationResult })`.

- [ ] **Step 1: Write failing tests** in `describe("renderDigest")`:
  - A log with one unreached critical unacknowledged event: the digest contains `; 1 not acknowledged; 1 alert couldn't reach your backup contacts.`
  - Two unreached events, both acknowledged: contains `; all acknowledged; 2 alerts couldn't reach your backup contacts.`
  - The `demoEvents` digest (no unreached) is unchanged: it does not contain `couldn't reach`.
- [ ] **Step 2: Run** `cd web && npx vitest run src/inference/text/pick.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** in `renderDigest`: insert the clause before the final period using the existing `plural(n, "alert")`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Verify the whole branch:** `cd web && npm test`, `npm run build`, and `npm --prefix web run test:texteval` all pass.
- [ ] **Step 6: Commit** `feat(P59): digest names escalations that reached nobody`.
