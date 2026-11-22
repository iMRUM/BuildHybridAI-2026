# P64 Escalation recipients: cap and name order Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Acks are never blocked by the size of `escalationRecipients`, and the alert detail lists backups alphabetically.

**Architecture:** One rules clause loses its `size() <= 50` check; `fromRecipients` orders uids by display name before grouping.

**Tech Stack:** Firestore security rules, `@firebase/rules-unit-testing` + vitest, React/TypeScript.

**Spec:** `docs/superpowers/specs/2026-11-22-p64-escalation-recipients-cap-and-order-design.md`

## Global Constraints

- Develop against the emulators; only the Firestore rules deploy to `hearthguard-2026` (`hosted:firebase`), after all tests pass.
- Clients must still be unable to create or change `escalationRecipients` (existing P60 test stays green).
- You are already in this item's isolated worktree. Do not create another worktree.
- At finishing, run `/pick done P64` first.

## Review Focus

- A map well over 50 entries (60) on an event: a primary's ack and a secondary's ack both succeed (Task 1).
- Names differing only in case ("dana", "Sam"): ordered ignoring case → "dana and Sam" (Task 2).
- Unnamed uids mixed with named: named first in alphabetical order, unnamed last (already in `joinNames`; Task 2 asserts the order).
- Two backups with the same name: order is stable (uid tie-break), no duplicate dropped (Task 2).
- `escalationRecipients: null` / absent still valid (existing tests).

---

### Task 1: Rules accept any-size `escalationRecipients`

**Files:**
- Modify: `firestore.rules:86-87` (comment), `firestore.rules:351-352` (`isValidEvent` clause)
- Test: `web/test/firestore.rules.test.ts` (after the P60 ack test, ~line 520)

- [ ] **Step 1: Write the failing test** `it("lets members acknowledge an event whose escalationRecipients has more than 50 entries (P64)")`: with rules disabled, seed `households/alice/events/e1` and `e2` as in the P60 test, each with `escalationRecipients` = 60 entries (`Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`u${i}`, "sent"]))`). Then `assertSucceeds` alice's ack on e1 and sam's ack on e2 (same ack payloads as the P60 test).
- [ ] **Step 2: Run** `npm --prefix web run test:rules` → the new test FAILS (ack denied).
- [ ] **Step 3: Implement**: the clause becomes `(!("escalationRecipients" in d) || d.escalationRecipients == null || d.escalationRecipients is map)`. Comment: replace "at most 50 entries" with "no size cap: only the backend writes it, and a cap could only block acks (P64)".
- [ ] **Step 4: Run** `npm --prefix web run test:rules` → all PASS, including "rejects escalationRecipients from a client (P60)".
- [ ] **Step 5: Commit** `fix(P64): an ack is never blocked by the size of escalationRecipients`.

### Task 2: Alert detail names backups alphabetically

**Files:**
- Modify: `web/src/ui/alerts/escalation.ts` (`fromRecipients`, the `uids` line)
- Test: `web/src/ui/alerts/escalation.test.ts` (inside `describe("escalationLine per recipient (P60)")`)

- [ ] **Step 1: Write failing tests** `it("lists names alphabetically, not in uid order (P64)")`, with `nameOf: { a: "Sam", b: "dana", c: "Lee", d: "" , e: "Lee" }`:
  - `recipients: { a: "sent", b: "sent", c: "sent" }` → `who: "dana, Lee and Sam"`.
  - `recipients: { a: "sent", d: "sent", b: "sent" }` → `who: "dana, Sam and a backup contact"`.
  - `recipients: { a: "no-devices", b: "no-devices" }` (result "no-devices") → `kind: "unreached", who: "dana and Sam"`.
  - `recipients: { a: "sent", c: "no-devices", b: "no-devices", e: "no-devices" }` → `partial`, `sentTo: "Sam"`, `missed: [{ who: "dana, Lee and Lee", why: "no-devices", count: 3 }]`.
- [ ] **Step 2: Run** `npm --prefix web test -- escalation` → the new test FAILS.
- [ ] **Step 3: Implement**: sort `uids` by `nameOf(uid)` using `localeCompare(…, undefined, { sensitivity: "base" })`, uid ascending as tie-break; unnamed (`trim()` empty) sort after all named. Update the doc comment of `fromRecipients` to say names are alphabetical.
- [ ] **Step 4: Run** `npm --prefix web test -- escalation` → PASS.
- [ ] **Step 5: Commit** `feat(P64): alert detail lists backups alphabetically`.

### Task 3: Full verification and rules deploy

- [ ] **Step 1:** `npm --prefix functions test`, `npm --prefix functions run test:emulator`, `npm --prefix web test`, `npm --prefix web run test:rules`, `npm --prefix web run build` → all pass. Record the counts.
- [ ] **Step 2:** After the branch merges into master, deploy the rules only: `npx -y firebase-tools@latest deploy --only firestore:rules --project hearthguard-2026` from the repo root → "Deploy complete!".
