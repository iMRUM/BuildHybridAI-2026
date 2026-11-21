# P34 Fall Voice Check-in Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After a confirmed `person-fallen` event, the detecting device (hub or phone node) asks aloud whether the person is OK. The outcome (`ok | no-answer | needs-help`) and a one-line transcript go on the event, and `needs-help` or `no-answer` pushes secondaries at once.

**Architecture:** A `web/src/checkin/` module runs one Live API audio session behind an injectable port and returns a `CheckinResult`. The hub dispatches it on `router.onConfirmed`, locally or via a `check-in` data-channel command to a phone node, and writes `event.checkin` once. `onEventWritten` in Functions sees the outcome and runs the existing escalation path immediately.

**Tech Stack:** TypeScript, React, Vite, vitest, Firebase JS SDK 13.4 (`firebase/ai` `getLiveGenerativeModel`, `startAudioConversation`), firebase-functions v2, Firestore rules + emulator tests.

**Spec:** `docs/superpowers/specs/2026-11-21-p34-fall-voice-check-in-design.md`

## Global Constraints

- Live model: `gemini-3.1-flash-live-preview`, via Firebase AI Logic `GoogleAIBackend` with App Check (same `getAI` options as `web/src/inference/router/firebaseRouter.ts:16`).
- Spoken question: "Are you OK? Say 'I'm fine' if you don't need help."
- Listen window: 15 s after the question; a hard cap of 25 s per session. The hub's command timeout for a node check-in is 40 s.
- Transcript ≤ 200 chars, one line. All UI copy is in English.
- A check-in failure never blocks or delays the primary push or the 60 s sweep.
- The session opens only after a confirmed fall and is closed when the check-in ends.
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P34` first. No new worktree. Ask choices and approvals with `AskUserQuestion`.

## Review Focus

1. Two writers for one escalation (trigger on `checkin` plus the sweep at 60 s): exactly one secondary push. The existing `pushClaims/{id}__escalation` claim covers this; Task 2 tests it.
2. A primary pressed "Seen it" before the check-in ended: no immediate escalation even on `no-answer` (`ack != null`). Task 2 tests it.
3. The phone node is offline or times out: the hub records `no-answer` with the reason, so escalation happens. Task 4 tests it.
4. The model calls `report_checkin` twice, or after the timeout: the first result wins, and only one write. Task 3 tests it.
5. A second confirmed fall from the same source while a check-in runs: no second session on that device; the second event gets `no-answer` with reason "busy". Task 4 tests it.

---

### Task 1: Event `checkin` field, repo write, rules

**Files:**
- Modify: `web/src/rules/model.ts` (types), `web/src/rules/eventsRepo.ts`, `firestore.rules` (header comment, `isValidEvent`, `isPrimaryEventUpdate`)
- Test: `web/src/rules/eventsRepo.test.ts`, `web/test/firestore.rules.test.ts`

**Interfaces:**
- Produces: `export type CheckinOutcome = "ok" | "no-answer" | "needs-help"`; `export type CheckinResult = { outcome: CheckinOutcome; transcript: string; reason?: string }`; `EventDoc.checkin?: { outcome: CheckinOutcome; transcript: string; at: Timestamp } | null`; `recordCheckin(db, hid, eventId, r: CheckinResult): Promise<void>` (writes `{ checkin: { outcome, transcript: boundText(transcript, 200), at: serverTimestamp() } }`; `reason` is not stored).

- [ ] **Step 1: Failing tests.** Repo: `recordCheckin` updates only `checkin` with the transcript trimmed to 200. Rules (emulator): a primary sets `checkin` on a confirmed event → allowed; a second set → denied; a secondary sets it → denied; outcome `"maybe"`, transcript of 201 chars, or `at != request.time` → denied; existing events without `checkin` still accept ack and verdict updates.
- [ ] **Step 2: Run** `npm --prefix web test -- eventsRepo` and `npm --prefix web run test:rules`, and expect the new cases to FAIL.
- [ ] **Step 3: Implement.** `checkin` is optional in `isValidEvent` (in `hasOnly`, not `hasAll`): `!("checkin" in d) || d.checkin == null || isValidCheckin(d.checkin)`, where `isValidCheckin` is: keys exactly `outcome, transcript, at`, outcome in the three, `isText(transcript, 0, 200)`, `at is timestamp`. In `isPrimaryEventUpdate`, add `"checkin"` to `hasOnly`, plus `(!keys.hasAny(["checkin"]) || (resource.data.get("checkin", null) == null && request.resource.data.checkin.at == request.time))`.
- [ ] **Step 4: Run** both suites again, and expect PASS.
- [ ] **Step 5: Commit** `feat(P34): event checkin field, repo write and rules`.

### Task 2: Immediate escalation in Functions

**Files:**
- Modify: `functions/src/notify.ts`, `functions/src/index.ts`
- Test: `functions/src/notify.test.ts`, `functions/test/notify.emulator.test.ts`

**Interfaces:**
- Produces: `EscalationLike.checkin?: { outcome: string } | null`; `shouldEscalate` returns false when `checkin?.outcome === "ok"`; `escalateNow(ev: EscalationLike | undefined): boolean` = `shouldEscalate(ev) && (outcome is "needs-help" or "no-answer")`; `buildEscalationMessage` body: `needs-help` → `Asked for help at the voice check-in. ${alertText}`; `no-answer` → `No answer to the voice check-in. ${alertText}`; otherwise unchanged.

- [ ] **Step 1: Failing unit tests:** `shouldEscalate` false for `ok`; `escalateNow` true for `needs-help` and `no-answer`, false for `ok`, for no checkin, with ack set, and with `escalatedAt` set; the escalation body for each outcome.
- [ ] **Step 2: Failing emulator tests:** `notifyEvent(kind: "escalation")` after a `needs-help` checkin sends once; a second call (the sweep) returns `already-sent`; with `ok`, `runSweep` past 60 s sends nothing.
- [ ] **Step 3: Implement.** In `onEventWritten`, after the primary push path, `if (escalateNow(after)) { const r = await notifyEvent(..., { kind: "escalation", afterSec: 0 }); throwIfUnsettled(r); }`. The primary-push and escalation branches are independent (one write can need both).
- [ ] **Step 4: Run** `npm --prefix functions test` and `npm --prefix functions run test:emulator`, and expect PASS. Run `npm --prefix functions run build` (tsc) clean.
- [ ] **Step 5: Commit** `feat(P34): escalate at once on a failed voice check-in`.

### Task 3: Check-in session (`web/src/checkin/`)

**Files:**
- Create: `web/src/checkin/session.ts` (controller, SDK-free), `web/src/checkin/liveCheckin.ts` (Firebase adapter), `web/src/checkin/README.md` (short)
- Test: `web/src/checkin/session.test.ts`

**Interfaces:**
- Consumes: `CheckinResult` (Task 1).
- Produces:
  - `export type LivePort = { start(onCall: (args: Record<string, unknown>) => void): Promise<void>; prompt(text: string): Promise<void>; stop(): Promise<void> }`
  - `export function runCheckin(port: LivePort, opts?: { listenMs?: number; capMs?: number; setTimer?; clearTimer? }): Promise<CheckinResult>`, defaults 15_000 / 25_000
  - `export function firebaseLivePort(): LivePort` in `liveCheckin.ts`: `getLiveGenerativeModel(ai, { model: "gemini-3.1-flash-live-preview", generationConfig: { responseModalities: [ResponseModality.AUDIO] }, systemInstruction, tools: [{ functionDeclarations: [report_checkin] }] })`, then `connect()`, then `startAudioConversation(session, { functionCallingHandler })`. `prompt` = `session.send(text)`. `stop` = controller.stop() and session.close().
  - `report_checkin` parameters: `outcome` enum `["ok", "needs-help"]` (required), `heard` string (what the person said, short).

- [ ] **Step 1: Failing tests** with a fake port: tool call `{outcome:"ok", heard:"I'm fine"}` → `{outcome:"ok", transcript:"I'm fine"}`, and `stop` called; `{outcome:"needs-help", heard:"help"}` → `needs-help`; no call within `listenMs` → `{outcome:"no-answer", transcript:""}`; `start` rejects (mic denied) → `no-answer` with `reason`; a second tool call after the first is ignored; an unknown outcome string → `needs-help` (fail safe); a long `heard` is cut to 200 chars, and newlines are collapsed.
- [ ] **Step 2: Run** `npm --prefix web test -- checkin`, and expect FAIL.
- [ ] **Step 3: Implement** `runCheckin`: start the port, prompt "Begin the check-in now.", arm the listen timer (from the prompt resolving) and the cap timer, resolve once, always `stop()`. System instruction: say exactly the spoken question from Global Constraints, then wait; call `report_checkin` with `ok` only if the person clearly says they are fine, `needs-help` for help, pain, distress, or a confused or unclear answer; say nothing else.
- [ ] **Step 4: Run** the tests, expect PASS, and run `npm --prefix web run build` (tsc) clean.
- [ ] **Step 5: Commit** `feat(P34): Live API check-in session`.

### Task 4: Hub dispatch and phone node handler

**Files:**
- Create: `web/src/checkin/dispatch.ts`, `web/src/checkin/nodeHandler.ts`, `web/src/ui/hub/useCheckin.ts`
- Modify: `web/src/ui/hub/HubScreen.tsx` (call `useCheckin` beside `useActionRunner`, line ~168), `web/src/ui/node/NodeScreen.tsx` (merge `checkinHandler` into `handlers`, line ~171)
- Test: `web/src/checkin/dispatch.test.ts`, `web/src/checkin/nodeHandler.test.ts`

**Interfaces:**
- Consumes: `ConfirmedEvent` (`web/src/inference/router/router.ts`), `PhoneTarget` shape (`web/src/actions/runner.ts`), `runCheckin`/`firebaseLivePort` (Task 3), `recordCheckin` (Task 1).
- Produces:
  - `createCheckinDispatcher(deps: { run: () => Promise<CheckinResult>; phones: () => PhoneTarget[]; hubSourceIds: () => string[]; record: (eventId: string, r: CheckinResult) => Promise<void>; timeoutMs?: number }): { handle(e: ConfirmedEvent): Promise<void> }`. Only `e.rule.id === "person-fallen"`. A hub source runs `run()` locally. A phone sends `{ type: "check-in" }` and expects the reply `{ type: "checkin", outcome, transcript }`. Anything else (offline, timeout, error reply, unknown source) → `{ outcome: "no-answer", transcript: "", reason }`. At most one in-flight check-in per device; a second event → `no-answer`, reason `"busy"`. Write errors are logged, not thrown.
  - `checkinHandler(run: () => Promise<CheckinResult>): Record<string, Handler>` → `"check-in"` replies `{ type: "checkin", outcome, transcript }`.
  - The phone send needs the 40 s timeout: if `webrtcSource.send` has no per-call timeout, wrap it with `Promise.race` and a 40 s timer in the dispatcher.

- [ ] **Step 1: Failing tests:** a non-fall event is ignored; a hub source runs locally and records the result; a phone source sends `check-in` and records its reply; phone timeout, phone error and no matching source → `no-answer`; busy → `no-answer` "busy"; the node handler maps a result to the reply.
- [ ] **Step 2: Run** `npm --prefix web test -- checkin`, and expect FAIL.
- [ ] **Step 3: Implement** the dispatcher, the handler, and the `useCheckin({ router, manager, hid })` hook (same `phones`/`hubSourceIds` lists as `useActionRunner`; `record` = `recordCheckin(db, hid, …)`; `run` = `() => runCheckin(firebaseLivePort())`), plus the wiring.
- [ ] **Step 4: Run** the full web suite `npm --prefix web test`, expect PASS, and build clean.
- [ ] **Step 5: Commit** `feat(P34): run the check-in on the detecting device`.

### Task 5: Alert view shows the check-in

**Files:**
- Modify: `web/src/ui/alerts/AlertDetail.tsx`, `web/src/ui/alerts/alerts.css` if needed
- Test: `web/src/ui/alerts/alerts.test.tsx`

**Interfaces:**
- Consumes: `EventDoc.checkin` (Task 1).
- Copy: outcome labels `ok` → "Check-in: says they're OK", `no-answer` → "Check-in: no answer", `needs-help` → "Check-in: asked for help"; transcript shown as `“<transcript>”` when non-empty; "Checking in…" for a `person-fallen` event with no `checkin` that is under 60 s old.

- [ ] **Step 1: Failing tests:** each outcome's label and transcript; "Checking in…" for a fresh fall without `checkin`; nothing for non-fall events.
- [ ] **Step 2: Run**, and expect FAIL. **Step 3: Implement.** **Step 4: Run** `npm --prefix web test`, and expect PASS.
- [ ] **Step 5: Commit** `feat(P34): alert view shows the voice check-in`.

### Task 6: Live verification

- [ ] **Step 1:** Run the emulators and the dev server, with the hub signed in on the laptop. Fall in view of the hub camera (still for 30 s). Confirm that the laptop speaks the question, "I'm fine" gives `checkin.outcome == "ok"` in the emulator UI, and no escalation stamp appears.
- [ ] **Step 2:** Repeat with silence (→ `no-answer`, `escalatedAt` set within 10 s of the write) and with "help" (→ `needs-help`).
- [ ] **Step 3:** Pixel 7a as the node: a fall seen by the phone camera makes the phone speak, and the outcome is recorded.
- [ ] **Step 4:** With the owner's OK, deploy rules, functions and hosting to `hearthguard-2026`, and repeat one outcome on the hosted app.
- [ ] **Step 5:** Record the results (dates, outcomes, latency to `escalatedAt`) in the item Log via `/pick done P34`.
