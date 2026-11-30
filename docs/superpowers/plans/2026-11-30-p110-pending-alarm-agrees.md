# P110 Pending Alarm Agrees Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A critical event still pending the cloud's check reads as an amber "Checking" on the hub's band, tile colour and card, with no answer buttons; an open warning leaves the card after 10 minutes.

**Architecture:** Two pure modules decide every surface: `verdict.ts` (card verdict and badge lead, via `leadEvent`) and `hubState.ts` (`alarmFor` for the answer buttons, `tileAlert` for the colour, `hubStatus` for the band). Shared predicates in `verdict.ts` make both agree; `hubState.ts` already imports `verdict.ts`, so the shared pieces live there.

**Tech Stack:** TypeScript, React, Vitest (`cd web && npm test`).

**Spec:** `docs/superpowers/specs/2026-11-30-p110-pending-alarm-agrees-design.md`

## Global Constraints

- Pending critical = warning (amber) on band, tile and card; no answer buttons until `status !== "pending"`.
- A critical alarm never drops until answered; an open warning leads the card only while `now - createdAt <= ALERT_WINDOW_MS` (`10 * 60_000`), and only when `now` is given.
- No change to router, functions, phone app or event schema. UI copy in English, plain; the new band copy goes through Impeccable `clarify`.
- Keep P103's link: `leadEvent`'s first step is the event `alarmFor` returns.
- Already in the item's worktree; no new worktree. Before finishing, run `/pick done P110`.

## Review Focus

1. A confirmed alarm and a newer pending critical on the same camera: buttons, band and card all name the confirmed one (Task 1 test "confirmed alarm leads over a newer pending critical", Task 2 hubStatus test).
2. Pending critical on one camera, confirmed alarm on another: band is the alarm (red), the pending tile is amber (Task 2 test "an alarm elsewhere outranks a check").
3. A pending critical with `createdAt: null` (no server time yet): band still says Checking, "Started just now" style text from `atTime` (Task 2 hubStatus test uses `createdAt: null`).
4. An open warning older than 10 minutes that is still cooling (P99): cooling still holds the card (Task 1 test).
5. Disconnected hub (`decisions` null) with an old open warning: no `now` means no window, unchanged (covered by the existing "disconnected" test, left as is).

---

### Task 1: Card lead and tone (`verdict.ts`)

**Files:**
- Modify: `web/src/ui/hub/verdict.ts` (`isOpenAlert` area, `fromEvent`, `leadEvent`)
- Modify: `web/src/ui/hub/hubState.ts:10` (re-export `ALERT_WINDOW_MS` from `verdict.ts`)
- Test: `web/src/ui/hub/verdict.test.ts` (`describe("what leads the card (P103)")` and a new `describe("a pending alarm and an old warning (P110)")`)

**Interfaces:**
- Produces (in `verdict.ts`):
  - `export const ALERT_WINDOW_MS = 10 * 60_000;` (moved; `hubState.ts` does `export { ALERT_WINDOW_MS } from "./verdict"` and imports it)
  - `export function isAlarm(e: EventDoc): boolean` — critical, open (`isOpenAlert`), and `status !== "pending"`
  - `export function isCheckingAlarm(e: EventDoc): boolean` — critical and `isPendingCheck(e)`
- `leadEvent(sourceId, events, rules, now?)` order: newest `isAlarm`; else newest `isCheckingAlarm`; else newest that is `isPendingCheck`, or `isOpenAlert` and (critical, or `now === undefined`, or within `ALERT_WINDOW_MS` of `now`; `createdAt` null counts as within), or cooling (with `now`).
- `fromEvent`: pending + critical → tone `"warning"`; text stays "Checking in the cloud…".

- [ ] **Step 1: Write the failing tests**

Update the existing P103 test "the card leads with the alarm the tile's answer buttons answer": with `fallPending` (critical, pending, newer) and `fireOpen` (confirmed, older), expect `leadEvent("s1", events, rules)` to be `alarmFor("s1", events)` and `.id` to be `"old"`, and `tileVerdict(...)` toMatchObject `{ text: "⚠ Unattended fire", tone: "critical" }`.

New tests:
- "a pending critical reads Checking in amber": `tileVerdict(src, newer, [event({ status: "pending" })], rules)` toMatchObject `{ text: "Checking in the cloud…", tone: "warning" }`.
- "a pending critical leads over a newer open warning (P43)": events `[warning w (confirmed, newer), critical pending p]` → `leadEvent(...).id === "p"`.
- "an open warning leaves the card after the window": `event({ severity: "warning", ruleName: "Door", createdAt: fromMillis(NOW - ALERT_WINDOW_MS - 1) })` with rule `r1` overridden to a warning rule with `cooldownSec: 0`; `leadEvent("s1", [w], rules, NOW)` is undefined; at `NOW - ALERT_WINDOW_MS + 1000` it is `w`.
- "a critical alarm never leaves the card": critical confirmed event at `NOW - 6 * ALERT_WINDOW_MS` → `leadEvent(..., NOW)` returns it.
- "a cooling warning past the window still holds (P99)": warning rule with `cooldownSec: 3600`, event at `NOW - ALERT_WINDOW_MS - 1` → `leadEvent(..., NOW)` returns it.

- [ ] **Step 2: Run to verify they fail**

Run: `cd web && npx vitest run src/ui/hub/verdict.test.ts`
Expected: the new and updated tests FAIL (tone `critical`, wrong lead, warning still leading).

- [ ] **Step 3: Implement** `ALERT_WINDOW_MS`, `isAlarm`, `isCheckingAlarm`, the new `leadEvent` order and `fromEvent` tone in `verdict.ts`; update the `leadEvent` doc comment (P110: a pending critical is "Checking", not an alarm). Re-export the constant from `hubState.ts`.

- [ ] **Step 4: Run to verify they pass**

Run: `cd web && npx vitest run src/ui/hub/`
Expected: verdict tests PASS. `badges.test.ts` and hubState tests may fail only where they assert the old behaviour; fix those in Task 2 if they are hubState, here if badges (the badge for a lead that is a confirmed alarm with a newer pending critical is now `alert`).

- [ ] **Step 5: Commit** `feat(P110): card reads a pending alarm as Checking in amber, warnings leave after 10 min`

### Task 2: Answer buttons, tile colour and band (`hubState.ts`)

**Files:**
- Modify: `web/src/ui/hub/hubState.ts` (`alarmFor`, `tileAlert`, `hubStatus`)
- Test: `web/src/ui/hub/hubState.test.ts`, `web/src/ui/hub/HubScreen.test.tsx`

**Interfaces:**
- Consumes: `isAlarm`, `isCheckingAlarm`, `ALERT_WINDOW_MS` from Task 1.
- `alarmFor(sourceId, events)`: newest `isAlarm` on the source, else null.
- `tileAlert`: `alarmFor` → `"critical"`; else any `isCheckingAlarm` on the source → `"warning"`; else unchanged.
- `hubStatus`: `alarms = events.filter(isAlarm)`; right after the alarm branch, the newest `isCheckingAlarm` `c` gives `{ tone: "warn", headline: \`Checking a possible ${lowerFirst(inRoom(c.ruleName, c.room))}…\`-style copy, detail: "Started <at(c)>. The cloud is double-checking before it alerts your phones." }`. Final wording from Impeccable `clarify`; the tests assert the agreed final strings.

- [ ] **Step 1: Write the failing tests**

`hubState.test.ts`:
- "alarmFor skips a pending critical": `alarmFor("s1", [event({ status: "pending" })])` is null; with `status: "confirmed"` it returns the event.
- "a pending critical colours the tile amber, red once confirmed": `tileAlert("s1", [event({ status: "pending" })], NOW)` is `"warning"`; confirmed is `"critical"`.
- "the band says Checking for a pending critical": `hubStatus({ snap: running, sources: [src("s1", "Kitchen")], events: [unattended({ status: "pending", createdAt: null })], now: NOW })` has `tone: "warn"`, headline matching `/Checking/` and naming "Kitchen", detail containing "before it alerts your phones" (exact strings after clarify); it does not contain "Answer it".
- "an alarm elsewhere outranks a check": events `[pending critical on s2, confirmed critical on s1]` → `tone: "alarm"`, headline names the s1 rule, no "more alarms" count for the pending one.

`HubScreen.test.tsx`: "P110: a pending alarm shows no answer buttons until the cloud confirms": same setup as the P100 `setup()` but the event has `status: "pending"`; the Kitchen tile has no "Seen it" button and no `role="alert"` band.

- [ ] **Step 2: Run to verify they fail**

Run: `cd web && npx vitest run src/ui/hub/hubState.test.ts src/ui/hub/HubScreen.test.tsx`
Expected: new tests FAIL.

- [ ] **Step 3: Run Impeccable `clarify`** on the two band strings (headline and detail) in the context of the existing band copy ("Answer it on the Kitchen tile, or on a phone."); put the result in the tests.

- [ ] **Step 4: Implement** the `alarmFor`, `tileAlert`, `hubStatus` changes and their doc comments.

- [ ] **Step 5: Run the full suite**

Run: `cd web && npm test`
Expected: all tests PASS; `npx tsc -b` (or the project's typecheck inside `npm test`) clean.

- [ ] **Step 6: Commit** `feat(P110): band, tile and answer buttons wait for the cloud on a pending alarm`
