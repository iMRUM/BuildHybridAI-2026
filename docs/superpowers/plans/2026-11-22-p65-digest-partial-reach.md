# P65 Digest Partial Reach Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The away digest and Ask-your-home never call a partly reached escalation "escalated to backup contacts"; they say "reached N of M backup contacts" and tally it apart.

**Architecture:** All in the text path. `compact.ts` derives a `"partial"` outcome from `EventDoc.escalationRecipients` (P60), writes it in the status words and a new `LogHeader.partial` count; `pick.ts` `renderDigest` names it in the first sentence. No names, no prompt change.

**Tech Stack:** TypeScript, Vitest (`npm --prefix web test`).

**Spec:** `docs/superpowers/specs/2026-11-22-p65-digest-partial-reach-design.md`

## Global Constraints

- Count only; no display names or uids in any text the model sees.
- Events without `escalationRecipients` (null, absent, or `{}`) keep the P59 wording and counting exactly.
- No prompt changes (`prompts.ts` untouched).
- Exact copy: status words `reached N of M backup contacts`; model tally `Partly reached backup contacts: P.`; digest clause `; N alert(s) reached only some of your backup contacts`.
- Do not create another worktree. Ask choices with `AskUserQuestion`. At finishing, run `/pick done P65` first.

## Review Focus

1. Map with every entry `sent` while `escalationResult` is also `sent` → plain "escalated" (not "reached 2 of 2"). Test in Task 1.
2. Map with no `sent` entries (all `no-devices`/`failed`) → "unreached", counted in `unreached`, even if `escalationResult` were `sent`. Test in Task 1.
3. Empty map `{}` → falls back to P59 logic. Test in Task 1.
4. Partial event that is a false alarm (owner-marked) → not counted in `partial` (real events only). Test in Task 1.
5. Digest with both unreached and partial events → both clauses present, sentence ends with one period. Test in Task 2.

---

### Task 1: Partial outcome in `compact.ts`

**Files:**
- Modify: `web/src/inference/text/compact.ts` (`escalationOutcome`, `eventStatusWords`, `LogHeader`, `compactLog` tally)
- Modify: `web/src/inference/text/fixtures.ts` (`EventSpec.escalationRecipients?`, spread in `eventFromSpec` like `escalationResult`)
- Test: `web/src/inference/text/compact.test.ts` (new `describe("partial reach (P65)")`; update the two `header` toEqual expectations near lines 101/105 to include `partial: 0`)

**Interfaces:**
- Produces:
  - `escalationOutcome(e: EventDoc): "escalated" | "partial" | "unreached" | null`
  - `reachCounts(e: EventDoc): { reached: number; total: number } | null` — null when the map is null/absent/empty; `reached` = entries equal to `"sent"`, `total` = entry count.
  - `LogHeader.partial: number` (real events only); `LogHeader.escalated` counts full reach only.

Rule: if `reachCounts(e)` is non-null: `reached === total` → `"escalated"`, `reached === 0` → `"unreached"`, else `"partial"`. Otherwise the existing P59 logic.

- [ ] **Step 1: Write failing tests** (base `fire` event from the existing test file, with `escalatedAt` set and `escalationResult: "sent"`):
  - `partial = { ...fire, escalationRecipients: { u1: "sent", u2: "no-devices" } }` → `escalationOutcome` is `"partial"`; `reachCounts` is `{ reached: 1, total: 2 }`; `eventStatusWords` contains `"reached 1 of 2 backup contacts"` and not `"escalated to backup contacts"`.
  - `all = { u1: "sent", u2: "sent" }` → `"escalated"`, words contain `"escalated to backup contacts"`.
  - `none = { u1: "failed", u2: "no-devices" }` (with `escalationResult: "sent"`) → `"unreached"`.
  - `{}` and `null` maps → same outcome as without the field (`"escalated"`).
  - `compactLog([partial, allSent, noneReached, partialFalseAlarm], opts).header` → `escalated: 1, partial: 1, unreached: 1`; `text` contains `"Escalated to backup contacts: 1. Partly reached backup contacts: 1. Couldn't reach backup contacts: 1."`.
  - With no partial events, `text` does not contain `"Partly reached"`.
- [ ] **Step 2: Run** `npm --prefix web test -- src/inference/text/compact.test.ts` → new tests FAIL.
- [ ] **Step 3: Implement** per Interfaces. Status words for partial: `` `reached ${reached} of ${total} backup contacts` ``. Tally line: `` `Escalated to backup contacts: ${escalated}.${partial > 0 ? ` Partly reached backup contacts: ${partial}.` : ""}${unreached > 0 ? ` Couldn't reach …` : ""} Not acknowledged: ${unacked}.` ``. Add `escalationRecipients?` to fixtures.
- [ ] **Step 4: Run** `npm --prefix web test -- src/inference/text` → PASS (fix any header `toEqual` that now needs `partial: 0`).
- [ ] **Step 5: Commit** `feat(P65): digest tallies partly reached escalations`.

### Task 2: Digest first sentence names partial reach

**Files:**
- Modify: `web/src/inference/text/pick.ts` (`renderDigest`)
- Test: `web/src/inference/text/pick.test.ts` (next to the P59 tests near line 126)

**Interfaces:**
- Consumes: `LogHeader.partial` from Task 1.

- [ ] **Step 1: Write failing tests:**
  - One partial event → first sentence ends `"; 1 alert reached only some of your backup contacts."`.
  - One unreached (`escalationResult: "no-devices"`, no map) and one partial event → contains `"; 1 alert couldn't reach your backup contacts; 1 alert reached only some of your backup contacts."` (one trailing period, unreached first).
  - No partial → no `"reached only some"`.
- [ ] **Step 2: Run** `npm --prefix web test -- src/inference/text/pick.test.ts` → FAIL.
- [ ] **Step 3: Implement:** build the tail as clauses: unreached clause (no period), then `` `; ${plural(h.partial, "alert")} reached only some of your backup contacts` `` when > 0, then `"."`.
- [ ] **Step 4: Run** `npm --prefix web test` (full), `npm --prefix web run build`, `npm --prefix web run test:texteval` → all pass.
- [ ] **Step 5: Commit** `feat(P65): digest names partly reached escalations`.
