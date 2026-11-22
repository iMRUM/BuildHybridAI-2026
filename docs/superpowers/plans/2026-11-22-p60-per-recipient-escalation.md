# P60 Per-recipient Escalation Outcome Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Store each backup contact's escalation outcome on the event, and make the alert detail name who got it and who didn't.

**Architecture:**
- `notifyEvent` (escalation kind) groups devices by uid and writes `escalationRecipients: {uid: result}` in the same batch as `escalatedAt` and `escalationResult`.
- `firestore.rules` accepts the field (Admin-only, absent at create).
- `escalationLine` reads the map: a primary viewer gets a "partial" line naming people, and a backup viewer gets their own outcome.

**Tech Stack:** TypeScript, Firebase Admin SDK (functions), Firestore rules, React + Vitest (web).

**Spec:** `docs/superpowers/specs/2026-11-22-p60-per-recipient-escalation-design.md`

## Global Constraints

- The sweep must never resend: `escalatedAt` stays the handled marker.
- Never claim a send that reached no device.
- Recipient results are `"sent" | "no-devices" | "failed"` (the existing `EscalationResult` type).
- Field name `escalationRecipients`. Rules allow null, or a map with `size() <= 50`. It is absent at create and Admin-only.
- Primary push (`notifyResult`) and `abandonEscalation` write no map. The away digest is untouched.
- An unnamed backup reads "a backup contact".
- UI copy is in English, and the existing sentences stay unchanged when there is no map.
- You are already in this item's isolated worktree. Do not create another worktree.
- Ask choices and approvals with `AskUserQuestion`.
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P60` first.

## Review Focus

1. **A backup with two phones where one send fails and one succeeds** → that uid is `sent`. This goes in Task 1's test.
2. **A recipient uid no longer in the household** (removed after the escalation), so there is no profile name → it reads "a backup contact" and doesn't crash. This goes in Task 3's test.
3. **A backup viewer who is in the map with `sent` while another backup failed** → "came to you", not "missed you". This goes in Task 3's test.
4. **A member acks an event carrying `escalationRecipients`** → the rules allow it. This goes in Task 2's test.
5. **An event from before P60** (`escalationResult` set, no map) → the existing lines are unchanged. Existing tests already cover it; keep them green.

---

### Task 1: Backend writes per-recipient results, plus P52 minors

**Files:**
- Modify: `functions/src/notify.ts`
- Test: `functions/test/notify.emulator.test.ts` (the `notifyEvent escalation` describe)

**Interfaces:**
- Produces: the event field `escalationRecipients: Record<string, EscalationResult>`, written only by the escalation kind. Also `export type RecipientResults = Record<string, EscalationResult>` and `export function recipientResults(uids: string[], devices: { uid: string }[], responses: { success: boolean }[]): RecipientResults` (a pure function: `responses[i]` matches `devices[i]`).

- [ ] **Step 1: Write the failing tests** (in the escalation describe; `seed` has u2 secondary with token t3)

```ts
it("records each backup's outcome: one reached, one with no phone (P60)", async () => {
  await db.doc("households/h1").set({ members: { u1: "primary", u2: "secondary", u3: "secondary" } });
  const { send } = fakeSend();
  expect(await notifyEvent(db, send, "h1", "e1", Date.now(), esc)).toBe("sent");
  const ev = await db.doc("households/h1/events/e1").get();
  expect(ev.get("escalationResult")).toBe("sent");
  expect(ev.get("escalationRecipients")).toEqual({ u2: "sent", u3: "no-devices" });
});

it("a backup whose only send failed is failed while another is sent (P60)", async () => {
  await db.doc("households/h1").set({ members: { u1: "primary", u2: "secondary", u3: "secondary" } });
  await db.doc("households/h1/members/u3/devices/d4").set({ token: "t4" });
  const { send } = fakeSend((t) => (t === "t4" ? "messaging/internal-error" : true));
  expect(await notifyEvent(db, send, "h1", "e1", Date.now(), esc)).toBe("sent");
  expect((await db.doc("households/h1/events/e1").get()).get("escalationRecipients")).toEqual({ u2: "sent", u3: "failed" });
});

it("a backup with one failed and one delivered phone is sent (P60)", async () => {
  await db.doc("households/h1/members/u2/devices/d5").set({ token: "t5" });
  const { send } = fakeSend((t) => (t === "t5" ? "messaging/internal-error" : true));
  await notifyEvent(db, send, "h1", "e1", Date.now(), esc);
  expect((await db.doc("households/h1/events/e1").get()).get("escalationRecipients")).toEqual({ u2: "sent" });
});

it("no-devices records every backup as no-devices; no secondaries records an empty map (P60)", async () => {
  await db.doc("households/h1/members/u2/devices/d3").delete();
  const { send } = fakeSend();
  await notifyEvent(db, send, "h1", "e1", Date.now(), esc);
  expect((await db.doc("households/h1/events/e1").get()).get("escalationRecipients")).toEqual({ u2: "no-devices" });
});

it("the primary push writes no recipients map (P60)", async () => { /* primary kind on seed event → get("escalationRecipients") undefined */ });

it("abandonEscalation does not write failed on an event acked meanwhile (P52 minor)", async () => {
  await db.doc("households/h1/events/e1").update({ ack: { by: "u1", at: Timestamp.now(), kind: "seen" } });
  vi.spyOn(logger, "error").mockImplementation(() => {});
  await abandonEscalation(db, "h1", "e1");
  vi.restoreAllMocks();
  expect((await db.doc("households/h1/events/e1").get()).get("escalationResult")).toBeUndefined();
});
```

Add a unit test in `functions/src/notify.test.ts` for `recipientResults`:
- `recipientResults(["a","b","c"], [{uid:"a"},{uid:"a"},{uid:"b"}], [{success:false},{success:true},{success:false}])` → `{a:"sent", b:"failed", c:"no-devices"}`

- [ ] **Step 2: Run them to make sure they fail.**
  - Run `npm --prefix functions test`, then `npm --prefix functions run test:emulator`.
  - Expected: the new tests fail. The undefined map fails, and the ack test fails because `escalationResult` is `"failed"`.

- [ ] **Step 3: Implement**
  - Keep `uid` on each collected device.
  - `recipientResults` builds the map: each recipient uid starts as `no-devices`, becomes `sent` if any of its responses succeeded, and is `failed` otherwise.
  - `markSent` takes an optional `recipients?: RecipientResults`. It writes `escalationRecipients` only when `kind === KINDS.escalation`. The no-devices path passes the map with every uid `no-devices` (an empty map when there are no secondaries).
  - In `abandonEscalation`, add `evSnap.get("ack") == null` to the `failed` guard. The claim still goes to `abandoned`.
  - The `notifyEvent` docstring states: primary stamps `notifiedAt` + `notifyResult`; escalation stamps `escalatedAt` + `escalationResult` + `escalationRecipients`.

- [ ] **Step 4: Run tests until they pass.**
  - Run `npm --prefix functions test && npm --prefix functions run test:emulator`.
  - Expected: all pass.

- [ ] **Step 5: Commit** `feat(P60): store each backup contact's escalation outcome`

### Task 2: Rules and model accept `escalationRecipients`

**Files:**
- Modify: `firestore.rules` (header comment near line 84, `isValidEvent` hasOnly and checks, `isValidNewEvent`)
- Modify: `web/src/rules/model.ts` (EventDoc, next to `escalationResult`)
- Test: `web/test/firestore.rules.test.ts`

**Interfaces:**
- Produces: `EventDoc.escalationRecipients?: Record<string, EscalationResult> | null`

- [ ] **Step 1: Write the failing tests** (next to the P52 tests)
  - `"lets members acknowledge an event that carries escalationRecipients (P60)"`:
    - Seed with rules disabled: `event({ status: "confirmed", createdAt: Timestamp.now(), escalatedAt: Timestamp.now(), escalationResult: "sent", escalationRecipients: { sam: "sent", bob: "no-devices" } })`.
    - `assertSucceeds` an ack by alice (primary) and an ack by sam.
  - `"rejects escalationRecipients from a client (P60)"`:
    - `assertFails(setDoc(ref(), event({ escalationRecipients: {} })))`.
    - Then create a valid event. `assertFails` updates of `{ escalationRecipients: { sam: "sent" } }` by alice and by sam.
- [ ] **Step 2: Run** `npm --prefix web run test:rules`.
  - Expected: the ack test fails.
- [ ] **Step 3: Implement.**
  - Add `"escalationRecipients"` to the `hasOnly` extras.
  - Add `(!("escalationRecipients" in d) || d.escalationRecipients == null || (d.escalationRecipients is map && d.escalationRecipients.size() <= 50))`.
  - Add `!("escalationRecipients" in d)` to `isValidNewEvent`, and a comment line in the header.
  - Make sure client updates can't change it. Follow how `escalationResult` is refused today.
  - Add the model field with a docstring: "P60: each backup contact's outcome, keyed by uid; absent before P60 and on a give-up."
- [ ] **Step 4: Run** `npm --prefix web run test:rules`.
  - Expected: all pass.
- [ ] **Step 5: Commit** `feat(P60): rules and model accept escalationRecipients`

### Task 3: Alert detail names who got it and who didn't

**Files:**
- Modify: `web/src/ui/alerts/escalation.ts`, `web/src/ui/alerts/Countdown.tsx`, `web/src/ui/alerts/AlertDetail.tsx` (`useBackupNames`)
- Test: `web/src/ui/alerts/escalation.test.ts`, `web/src/ui/alerts/alerts.test.tsx` (the `escalation countdown` describe)

**Interfaces:**
- Consumes: `EventDoc.escalationRecipients` (Task 2).
- Produces:
  - `EscalationInput` gains:
    - `recipients: Record<string, EscalationResult> | null`
    - `nameOf: Record<string, string>` (uid → display name, `""` when the profile has none; every secondary except the viewer)
    - `viewerUid: string`
  - New export `joinNames(names: string[]): string`.
  - `EscalationLine` gains `{ kind: "partial"; sentTo: string; at: string; missed: { who: string; why: UnreachedWhy; count: number }[] }`.
  - `unreached` gains `count: number`.
- `Countdown` props: `names: string[]` is replaced by `backups: { uid: string; name: string }[]`. `AlertDetail` builds it from `useBackupNames` (which now returns `{uid, name}[]`) and passes the viewer's uid.

- [ ] **Step 1: Write the failing tests** in `escalation.test.ts`
  - Base adds `recipients: null, nameOf: { u2: "Dana" }, viewerUid: "me"`.
  - Existing tests are kept. Each is adjusted only so it supplies the new fields.

```ts
describe("escalationLine per recipient (P60)", () => {
  const at = { escalatedAtMs: 61_000, result: "sent" as const, nameOf: { u2: "Dana", u3: "Sam" } };
  it("names who got it and who didn't", () => {
    expect(line({ ...at, recipients: { u2: "sent", u3: "no-devices" } })).toEqual({
      kind: "partial", sentTo: "Dana", at: clockTime(61_000), missed: [{ who: "Sam", why: "no-devices", count: 1 }],
    });
  });
  it("names everyone when all were reached", () => {
    expect(line({ ...at, recipients: { u2: "sent", u3: "sent" } })).toMatchObject({ kind: "sent", who: "Dana and Sam" });
  });
  it("names everyone when nobody was reached", () => {
    expect(line({ ...at, result: "no-devices", recipients: { u2: "no-devices", u3: "no-devices" } }))
      .toEqual({ kind: "unreached", who: "Dana and Sam", why: "no-devices", count: 2 });
  });
  it("groups missed backups by reason", () => {
    expect(line({ ...at, nameOf: { u2: "Dana", u3: "Sam", u4: "Lee" }, recipients: { u2: "sent", u3: "no-devices", u4: "failed" } }))
      .toMatchObject({ kind: "partial", missed: [{ who: "Sam", why: "no-devices", count: 1 }, { who: "Lee", why: "failed", count: 1 }] });
  });
  it("reads an unknown or unnamed recipient as a backup contact", () => {
    expect(line({ ...at, nameOf: { u2: "" }, recipients: { u2: "sent", gone: "no-devices" } }))
      .toMatchObject({ kind: "partial", sentTo: "a backup contact", missed: [{ who: "a backup contact" }] });
  });
  it("a backup viewer sees their own outcome", () => {
    const sec = { ...at, viewerRole: "secondary" as const, viewerUid: "u2" };
    expect(line({ ...sec, recipients: { u2: "sent", u3: "failed" } })).toEqual({ kind: "came-to-you" });
    expect(line({ ...sec, recipients: { u2: "no-devices", u3: "sent" } })).toEqual({ kind: "missed-you", why: "no-devices" });
  });
  it("says no backup for a failed give-up with no backups (P52 minor)", () => {
    expect(line({ result: "failed", backupNames: [], nameOf: {} })).toEqual({ kind: "no-backup" });
  });
});
describe("joinNames", () => {
  it("joins with commas and 'and', and counts unnamed ones", () => {
    expect(joinNames(["Dana"])).toBe("Dana");
    expect(joinNames(["Dana", "Sam", "Lee"])).toBe("Dana, Sam and Lee");
    expect(joinNames([""])).toBe("a backup contact");
    expect(joinNames(["", ""])).toBe("2 backup contacts");
    expect(joinNames(["Dana", ""])).toBe("Dana and a backup contact");
  });
});
```

(Drop `backupNames` from `EscalationInput` if `nameOf` replaces it fully. If you do, fix the tests to use `nameOf`, and keep the base fixture's single backup "Dana" as `{ u2: "Dana" }`. The no-backup check then reads `Object.keys(nameOf).length === 0`.)

In `alerts.test.tsx` (`escalation countdown`), with `household.members` adding `u3: "secondary"` and profiles adding `{ uid: "u3", displayName: "Sam" }`:
- `"names who got it and who didn't (P60)"`: an event with `escalatedAt`, `escalationResult: "sent"` and `escalationRecipients: { u2: "sent", u3: "no-devices" }` gives exactly `` `Sent to Dana at ${time}. Couldn't reach Sam. Alerts aren't turned on on their phone.` ``.

- [ ] **Step 2: Run** `npm --prefix web test -- src/ui/alerts`.
  - Expected: the new tests fail.
- [ ] **Step 3: Implement.**
  - When `recipients` is non-null and non-empty:
    - **Primary viewer:** split the keys into sent and missed. Group missed in the order `no-devices`, then `failed`. All sent → `sent` with `joinNames`. None sent → `unreached`, with `why` = `no-devices` only if every entry is `no-devices` (else `failed`). Otherwise → `partial`.
    - **Secondary viewer** in the map: their entry decides. `sent` → `came-to-you`, else `missed-you`.
  - With no map: today's logic, with `who` coming from `nameOf` values.
  - `Countdown` copy:
    - `partial` → `Sent to ${sentTo} at ${at}.`, then for each group a space and `Couldn't reach ${who}.`. For `no-devices` add ` Alerts aren't turned on on their ${count > 1 ? "phones" : "phone"}.`.
    - `unreached` uses `count` for the plural.
  - Pre-P60 lines are unchanged: "your backup contacts" stays the no-map fallback for several.
- [ ] **Step 4: Run** `npm --prefix web test`.
  - Expected: all pass.
- [ ] **Step 5: Commit** `feat(P60): alert detail names who got the backup alert and who didn't`

### Task 4: Full verification and deploy

- [ ] Run each of these and record the exact counts:
  - `npm --prefix functions test`
  - `npm --prefix functions run test:emulator`
  - `npm --prefix web test`
  - `npm --prefix web run test:rules`
  - `npm --prefix web run build`
- [ ] After the final whole-branch review, deploy:
  - `npx -y firebase-tools@latest deploy --only functions,firestore:rules --project hearthguard-2026`
  - Expected: "Deploy complete!". Hosting is not deployed from the worktree (no env files), the same as P52.
