# P61 First Alert Reached No Phone Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record when the primary push reached no phone (`notifyResult: "no-devices"`) and say so on the alert detail, the alert feed and a hub banner.

**Architecture:** `notifyEvent` writes `notifyResult` in the same batch as `notifiedAt` (the P52 pattern for `escalationResult`). The rules accept it only from the Admin SDK. A shared pure helper `reachedNoPhone(ev)` drives three UI spots: the detail line, the feed badge, and the `NoPhoneBanner` component on the hub.

**Tech Stack:** Firebase Functions v2 (TypeScript, vitest, Firestore emulator), Firestore rules (`@firebase/rules-unit-testing`), Vite + React (vitest + Testing Library).

**Spec:** `docs/superpowers/specs/2026-11-22-p61-first-alert-reached-no-phone-design.md`

## Global Constraints

- The field name is `notifyResult`, and its values are exactly `"sent" | "no-devices"`. The TS type is `PrimaryResult` (`NotifyResult` is already taken in `functions/src/notify.ts`).
- `notifiedAt` stays the handled marker: no-devices still stamps it, so the trigger never resends.
- Events without `notifyResult` (from before P61) show nothing.
- Copy (verbatim):
  - Detail: `No phone got this alert. Alerts aren't turned on on a main contact's phone.`
  - Feed badge: `No phone alerted`
  - Hub banner: `No phone got the last alert: {ruleName} — {room}, {time}. Turn on alerts on a phone so the next one reaches you.` plus a `Dismiss` button. `{time}` is `clockTime(createdAt)`, or `just now` when `createdAt` is null.
- UI is English. No new Firestore reads for the hub (it uses the events `HubScreen` already has).
- Work in this worktree only. Do not create another worktree.

## Review Focus

1. A primary member acks (Seen) an event carrying `notifyResult`. The rules must allow it. Pinned in Task 1, Step 5.
2. A client (primary or secondary) tries to write `notifyResult` on create or update. It must be denied. Pinned in Task 1, Step 5.
3. Several open no-phone events. The banner names the newest. After Dismiss, a *newer* no-phone event shows the banner again, and an older one doesn't. Pinned in Task 3.
4. An event acked or dismissed elsewhere. The banner disappears without a reload. Pinned in Task 3 (rerender with acked event).
5. The escalation path must not change. Its result stays in `escalationResult`, and no `notifyResult` is written for it. Pinned in Task 1, Step 1 (the escalation no-devices test asserts `notifyResult` undefined).

---

### Task 1: Server records `notifyResult`; rules accept it

**Files:**
- Modify: `functions/src/notify.ts` (`KINDS.primary.resultField`, `markSent` param type, new `PrimaryResult` type, docstring)
- Modify: `firestore.rules` (header comment ~L84, `isValidEvent` ~L324 and ~L346, `isValidNewEvent` ~L364)
- Modify: `web/src/rules/model.ts` (`PrimaryResult` type, `EventDoc.notifyResult?`)
- Test: `functions/test/notify.emulator.test.ts`, `web/test/firestore.rules.test.ts`

**Interfaces:**
- Produces: `export type PrimaryResult = "sent" | "no-devices"` in both `functions/src/notify.ts` and `web/src/rules/model.ts`. `EventDoc.notifyResult?: PrimaryResult | null`.

- [ ] **Step 1: Write failing emulator tests** in `functions/test/notify.emulator.test.ts`:
  - Extend `"no devices → no-devices, notifiedAt stamped"`: `expect(ev.get("notifyResult")).toBe("no-devices")`. Then a second `notifyEvent` call returns `"already-sent"`, with `calls` still length 0.
  - New `"a primary push that reaches a device records notifyResult sent"`: `notifyEvent(db, fakeSend().send, "h1", "e1")` → `"sent"`, and `notifyResult === "sent"`.
  - In the escalation `"no secondaries gives no-devices and stamps escalatedAt"` test, add `expect(ev.get("notifyResult")).toBeUndefined()`.
- [ ] **Step 2: Run** `npm --prefix functions run test:emulator`. Expected: the two new assertions FAIL (`notifyResult` undefined).
- [ ] **Step 3: Implement.** Set `primary.resultField: "notifyResult"`. Widen `markSent(result: PrimaryResult | EscalationResult)`, or narrow it to `"sent" | "no-devices"`; both call sites pass only those two. Update the `notifyEvent` docstring to name `notifyResult`.
- [ ] **Step 4: Run** `npm --prefix functions test && npm --prefix functions run test:emulator`. Expected: all pass.
- [ ] **Step 5: Write failing rules tests** in `web/test/firestore.rules.test.ts`, next to the P52 tests:
  - `"lets members acknowledge an event that carries notifyResult (P61)"`: seed with rules disabled `event({ status: "confirmed", createdAt: Timestamp.now(), notifiedAt: Timestamp.now(), notifyResult: "no-devices" })`. Then `assertSucceeds` ack by alice (primary) and by sam (secondary), on two separate event docs as in the P52 test.
  - `"rejects notifyResult from a client (P61)"`: `assertFails` on create with `notifyResult: "sent"`, and on update by alice and by sam.
- [ ] **Step 6: Run** `npm --prefix web run test:rules`. Expected: the ack test FAILS (`hasOnly` rejects the key).
- [ ] **Step 7: Implement rules.** Add `"notifyResult"` to the `hasOnly` extras. Add `&& (!("notifyResult" in d) || d.notifyResult == null || d.notifyResult in ["sent", "no-devices"])`, `&& !("notifyResult" in d)` in `isValidNewEvent`, and a header comment line. The update functions already exclude it, because `changed().hasOnly` lists don't include it.
- [ ] **Step 8: Add the model type** in `web/src/rules/model.ts`.
- [ ] **Step 9: Run** `npm --prefix web run test:rules`. Expected: all pass.
- [ ] **Step 10: Commit** `feat(P61): record notifyResult next to notifiedAt`.

### Task 2: Alert detail line and feed badge

**Files:**
- Create: `web/src/ui/alerts/noPhone.ts` (`reachedNoPhone`)
- Modify: `web/src/ui/alerts/AlertDetail.tsx` (in `Body`, after the header and before `CheckinLine`), `web/src/ui/alerts/AlertsScreen.tsx` (row tags, ~L178), `web/src/ui/alerts/alerts.css` if a style is needed
- Test: `web/src/ui/alerts/alerts.test.tsx` (new `describe("no phone got it (P61)")`), `web/src/ui/alerts/noPhone.test.ts`

**Interfaces:**
- Produces: `export function reachedNoPhone(ev: Pick<EventDoc, "notifyResult">): boolean`. True only for `"no-devices"`.

- [ ] **Step 1: Write failing tests.**
  - `noPhone.test.ts`: `reachedNoPhone({ notifyResult: "no-devices" })` is true. `"sent"`, `null` and `{}` are false.
  - In `alerts.test.tsx`, use the existing `detail()` and `feed()` helpers and the `event()` factory in that file:
    - Detail with `notifyResult: "no-devices"` shows the exact detail copy, with `role="status"`.
    - With `notifyResult: "sent"` and with the field absent, `queryByText(/No phone got this alert/)` is null.
    - Feed row with `"no-devices"` shows `No phone alerted`. Absent: no badge.
- [ ] **Step 2: Run** `npm --prefix web test -- src/ui/alerts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Detail: `<p className="banner warn no-phone" role="status">…</p>` when `reachedNoPhone(ev)`.
  - Feed: `<span className="badge badge-warn">No phone alerted</span>`. Reuse an existing warn badge class if alerts.css has one; otherwise add `.badge-warn` using the existing warn color tokens.
- [ ] **Step 4: Run** `npm --prefix web test -- src/ui/alerts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(P61): alert detail and feed say no phone got the alert`.

### Task 3: Hub banner

**Files:**
- Create: `web/src/ui/hub/NoPhoneBanner.tsx`, `web/src/ui/hub/NoPhoneBanner.test.tsx`
- Modify: `web/src/ui/hub/HubScreen.tsx` (render `<NoPhoneBanner events={evs} />` inside `.hub-banners`, after `SoundBanners`)

**Interfaces:**
- Consumes: `reachedNoPhone` (Task 2), `isOpenAlert` from `./EventTimeline`, `clockTime` from `../alerts/escalation`.
- Produces: `export function noPhoneTarget(events: EventDoc[]): EventDoc | null`, which returns the newest event (by `createdAt`, null counts as newest) with `isOpenAlert(e) && reachedNoPhone(e)`. Also `export function NoPhoneBanner({ events }: { events: EventDoc[] })`.

- [ ] **Step 1: Write failing tests** in `NoPhoneBanner.test.tsx`, using `event()` from `./fixtures.test-util`:
  - `noPhoneTarget` returns null when no event has `"no-devices"`, and when the only one is acked or `status: "dismissed"` or `severity: "info"`. With two open no-phone events it returns the newer one.
  - Rendering with one open critical `"no-devices"` event (ruleName "Unattended fire", room "Kitchen", createdAt fixed) shows the exact banner copy with `clockTime` of that time.
  - Clicking `Dismiss` hides it. Rerendering with the same events keeps it hidden. Rerendering with a newer no-phone event shows it again, naming the newer event.
  - Rerendering after the event becomes acked hides it.
  - In `HubScreen.test.tsx`, add one test: a hub whose events include an open `"no-devices"` event shows `/No phone got the last alert/`. Use that file's existing events injection.
- [ ] **Step 2: Run** `npm --prefix web test -- src/ui/hub/NoPhoneBanner src/ui/hub/HubScreen`. Expected: FAIL.
- [ ] **Step 3: Implement.** Keep the dismissed event id in `useState<string | null>`. Show the banner when `target && target.id !== dismissedId`. Markup: `<p className="banner warn" role="status">{copy} <button className="link" onClick=…>Dismiss</button></p>`, matching the hub's error banner.
- [ ] **Step 4: Run** the same tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(P61): hub banner when the last alert reached no phone`.

### Task 4: Whole-suite check, queue touches, deploy

- [ ] **Step 1: Update** P61's index row in `docs/queue/README.md`: touches become `functions/, web/src/ui/alerts, web/src/ui/hub, firestore.rules, hosted:firebase`. Run `pickq.py validate`.
- [ ] **Step 2: Run** `npm --prefix functions test`, `npm --prefix functions run test:emulator`, `npm --prefix web test`, `npm --prefix web run test:rules`, `npm --prefix web run build`. Expected: all pass. Record the counts.
- [ ] **Step 3: Merge master** if it moved (P58 may have landed in `HubScreen.tsx`). Keep both banners, then rerun step 2.
- [ ] **Step 4: Deploy.** This is a shared-project action, so ask the owner first. Then run `firebase deploy --only functions,firestore:rules --project hearthguard-2026` from the worktree. Hosting needs `web/.env*.local`; if they're absent, say the UI reaches Hosting with the next master deploy, as P52 did.
- [ ] **Step 5: Commit** `docs(P61): touches`.
