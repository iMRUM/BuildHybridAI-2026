# P52 Escalation Reached Nobody Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record whether an escalation reached any device (`escalationResult`) and make the alert detail say "Couldn't reach …" when it didn't.

**Architecture:** `escalatedAt` stays the "handled" marker the sweep keys on. The escalation path of `notifyEvent` writes `escalationResult` in the same batch; `abandonEscalation` writes `"failed"`. Rules allow the field (Admin only). The web `escalationLine` reads it.

**Tech Stack:** TypeScript, Firebase Functions v2 + Admin SDK, Firestore rules, React, Vitest, Firebase emulators.

**Spec:** `docs/superpowers/specs/2026-11-22-p52-escalation-reached-nobody-design.md`

## Global Constraints

- Field: `escalationResult: "sent" | "no-devices" | "failed"`, absent on old events and at create; written only by Cloud Functions (Admin SDK).
- The primary push (`notifiedAt`) is unchanged.
- Copy (exact):
  - sent: `Sent to ${who} at ${at}.` (unchanged)
  - no-devices, primary viewer: `Couldn't reach ${who}. Alerts aren't turned on on their phone.`
  - failed, primary viewer: `Couldn't reach ${who}.`
  - no-devices, secondary viewer: `Nobody answered in time, but this didn't reach your phone. Alerts are off on it.`
  - failed, secondary viewer: `Nobody answered in time, but this didn't reach your phone.`
  - `who`: one backup → name (or "your backup contact" if blank); several → "your backup contacts". Sentence-initial "Couldn't reach your backup contacts." is fine.
- Deploy only to `hearthguard-2026`, only functions and firestore rules.

## Review Focus

1. Primary acks ("Seen it") an event that already carries `escalationResult` → must succeed under rules (`isValidEvent` uses `hasOnly`). Test in Task 2.
2. A second sweep after a no-devices escalation → no resend, no re-stamp. Test in Task 1.
3. Abandon on an event that was acked or escalated meanwhile → `escalationResult` not overwritten. Test in Task 1.
4. Legacy escalated event without `escalationResult` and with backups → still "Sent to … at …". Test in Task 3.
5. `failed` with `escalatedAt` null → countdown/"Sending…" ends; also when `backupNames` is empty, show existing "no-backup". Test in Task 3.

---

### Task 1: Backend records the escalation outcome

**Files:**
- Modify: `functions/src/notify.ts` (`markSent` ~235, `no-devices` ~260, `abandonEscalation` ~303)
- Modify: `functions/src/escalate.ts` (`SweepCounts`, `attempt`)
- Test: `functions/test/notify.emulator.test.ts`, `functions/test/escalate.emulator.test.ts`

**Interfaces:**
- Produces: `export type EscalationResult = "sent" | "no-devices" | "failed"` in `notify.ts`; `SweepCounts = { sent; unreached; skipped; abandoned; failed }` (all numbers).

- [ ] **Step 1: Failing tests** in `notify.emulator.test.ts` "notifyEvent escalation":
  - "sends to secondaries…" additionally: `expect(ev.get("escalationResult")).toBe("sent")`.
  - "no secondaries gives no-devices…": `escalationResult === "no-devices"`; second `notifyEvent` call returns `"already-sent"` and `calls` stays 0.
  - New "secondary without a device token gives no-devices": household `{ members: { u1: "primary", u3: "secondary" } }` with u3's device docs deleted → `"no-devices"`, `escalationResult === "no-devices"`.
  - New "abandonEscalation records failed on the event": after `abandonEscalation` → event `escalationResult === "failed"`, `escalatedAt` null.
  - New "abandonEscalation does not overwrite a sent result": send first, then abandon → `escalationResult === "sent"`.
  - Primary push test ("sends once to primaries only…"): `ev.get("escalationResult")` is `undefined`.
  In `escalate.emulator.test.ts`: add `unreached: 0` to every `toEqual` count object; new test "counts a no-devices escalation as unreached, once": household with no secondary tokens, overdue event → `{ sent: 0, unreached: 1, … }`, second run `unreached: 0`; abandon test also asserts event `escalationResult === "failed"`.
- [ ] **Step 2: Run** `cd functions && npm run test:emulator` → new assertions FAIL.
- [ ] **Step 3: Implement.** `markSent(result?: EscalationResult)` adds `escalationResult: result` to the event update only for `kind === KINDS.escalation` (add a `resultField: "escalationResult" | null` to `KINDS`). `no-devices` path passes `"no-devices"`, success path `"sent"`. `abandonEscalation`: in its transaction also `tx.get(eventRef)` (before writes); when it changes the claim and the event exists with `escalatedAt == null` and no `escalationResult`, `tx.update(eventRef, { escalationResult: "failed" })`. `runSweep.attempt`: `"sent"` → `sent++`, `"no-devices"` → `unreached++`.
- [ ] **Step 4: Run** `cd functions && npm run test:emulator && npm test && npm run build` → all PASS.
- [ ] **Step 5: Commit** `feat(P52): escalation records whether it reached a device`.

### Task 2: Rules and model allow `escalationResult`

**Files:**
- Modify: `firestore.rules` (header comment ~83; `isValidEvent` ~318)
- Modify: `web/src/rules/model.ts` (`EventDoc`)
- Test: `web/test/firestore.rules.test.ts`

**Interfaces:**
- Produces: `EventDoc.escalationResult?: EscalationResult | null`, `export type EscalationResult = "sent" | "no-devices" | "failed"` in `model.ts`.

- [ ] **Step 1: Failing tests** in the events describe of `firestore.rules.test.ts`:
  - "lets a primary acknowledge an event that carries escalationResult": seed (rules disabled) the event with `escalatedAt: Timestamp`, `escalationResult: "no-devices"` → primary ack `assertSucceeds`; same for secondary ack.
  - "rejects escalationResult from a client": create with `escalationResult: "sent"` fails; primary/secondary `updateDoc({ escalationResult: "sent" })` fails.
- [ ] **Step 2: Run** `cd web && npm run test:rules` → first test FAILS.
- [ ] **Step 3: Implement.** `hasOnly(fields.concat(["checkin", "escalationResult"]))`; `&& (!("escalationResult" in d) || d.escalationResult == null || d.escalationResult in ["sent", "no-devices", "failed"])`; `isValidNewEvent` adds `&& !("escalationResult" in d)`. Update the header comment. Update `EventDoc`.
- [ ] **Step 4: Run** `cd web && npm run test:rules` → PASS.
- [ ] **Step 5: Commit** `feat(P52): rules allow the backend's escalationResult`.

### Task 3: Alert detail tells the truth

**Files:**
- Modify: `web/src/ui/alerts/escalation.ts`, `web/src/ui/alerts/Countdown.tsx`
- Test: `web/src/ui/alerts/escalation.test.ts`, `web/src/ui/alerts/alerts.test.tsx`

**Interfaces:**
- Consumes: `EscalationResult` from `web/src/rules/model.ts` (Task 2).
- Produces: `EscalationInput.result: EscalationResult | null`; new `EscalationLine` kinds `{ kind: "unreached"; who: string; why: "no-devices" | "failed" }` and `{ kind: "missed-you"; why: "no-devices" | "failed" }`.

- [ ] **Step 1: Failing tests** in `escalation.test.ts` (default `result: null`):
  - escalated + `result: "no-devices"` + `backupNames: ["Dana"]` → `{ kind: "unreached", who: "Dana", why: "no-devices" }`.
  - `escalatedAtMs: null`, `result: "failed"`, past deadline → `{ kind: "unreached", who: "Dana", why: "failed" }` (not "sending").
  - secondary viewer with `"no-devices"` → `{ kind: "missed-you", why: "no-devices" }`; with `"failed"` → `why: "failed"`.
  - escalated, `result: "sent"` → `"sent"`; escalated, `result: null` (legacy) → `"sent"`.
  - `result: "no-devices"`, `backupNames: []` → `"no-backup"`.
  - two backups + no-devices → `who: "your backup contacts"`.
  In `alerts.test.tsx` (near line 515): detail with `escalatedAt` + `escalationResult: "no-devices"` shows exact text "Couldn't reach Dana. Alerts aren't turned on on their phone." and not "Sent to"; with `"failed"` and no `escalatedAt` shows "Couldn't reach Dana.".
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/alerts` → FAIL.
- [ ] **Step 3: Implement.** In `escalationLine`, after the `none` guard: `const why = i.result === "no-devices" || i.result === "failed" ? i.result : null;` if `i.escalatedAtMs !== null || i.result === "failed"`: secondary → `why ? missed-you : came-to-you`; no backups → `no-backup`; `why` → `unreached`; else `sent` (only when `escalatedAtMs !== null`). Replace the stale comment at line 56. `Countdown` passes `result: ev.escalationResult ?? null` and renders the Global Constraints copy for the two new kinds.
- [ ] **Step 4: Run** `cd web && npm test && npm run build` → PASS.
- [ ] **Step 5: Commit** `feat(P52): alert detail says when escalation reached nobody`.

### Task 4: Deploy

- [ ] **Step 1:** From repo root of the worktree: `npx -y firebase-tools@latest deploy --only functions,firestore:rules --project hearthguard-2026` → "Deploy complete!".
- [ ] **Step 2:** Record the deploy output line in the item Log during `/pick done P52`.
