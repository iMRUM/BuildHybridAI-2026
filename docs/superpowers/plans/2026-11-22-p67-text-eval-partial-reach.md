# P67 Partial-reach text-eval cases Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Text-eval cases that catch a regression in how partial backup reach is described, plus a single computation of reach counts per event.

**Architecture:** `compact.ts` gets one `escalationReach` helper that both `escalationOutcome` and `eventStatusWords` use. The texteval case format forwards `escalationResult`/`escalationRecipients` to `eventFromSpec` and validates them. Three cases are added to `logs.json`, and an offline guard renders the ideal pick through the real renderers and grades it.

**Tech Stack:** TypeScript, Vitest, Vite (web/ and tools/texteval/).

**Spec:** `docs/superpowers/specs/2026-11-22-p67-text-eval-partial-reach-design.md`

## Global Constraints

- Count only: no backup-contact names in prompts.
- Wording unchanged: "reached N of M backup contacts", "escalated to backup contacts", "couldn't reach backup contacts", header "Partly reached backup contacts: N.", digest "reached only some of your backup contacts".
- Valid `EscalationResult` values: `sent`, `no-devices`, `failed`.
- Live runs only on the quota project (`texteval:quota`), before Mon 2026-11-23 23:59 PT.

## Review Focus

1. A case's `escalationRecipients` with an unknown value (`"ok"`) must fail validation, not count silently as unreached. Test in Task 2.
2. `escalationRecipients` given without `escalated: true` must still produce partial outcome (the map decides). Covered by the guard in Task 3: the ask case omits nothing, but the digest cases set `escalated: true`; Task 2's logEvents test checks the map is forwarded as given.
3. `escalationReach` on an empty or null map must fall back to P59 (existing tests in `compact.test.ts` "falls back to P59 without a map" pin this; keep them).
4. The mixed digest must mention both full and partial reach. The guard in Task 3 checks it.
5. A partial-reach false alarm must not count as partial (existing test "tallies partial apart, real events only").

---

### Task 1: One reach computation in compact.ts

**Files:**
- Modify: `web/src/inference/text/compact.ts` (`reachCounts`, `escalationOutcome`, `eventStatusWords`)
- Test: `web/src/inference/text/compact.test.ts` ("partial reach (P65)")

**Interfaces:**
- Produces: `export function escalationReach(e: EventDoc): { outcome: "escalated" | "partial" | "unreached"; reached: number; total: number } | { outcome: "escalated" | "unreached"; reached: null; total: null } | null`. Simpler accepted form: `{ outcome; counts: { reached: number; total: number } | null } | null`. `escalationOutcome(e)` returns `escalationReach(e)?.outcome ?? null`. `reachCounts` stays exported and unchanged.

- [ ] **Step 1: Add test** in "partial reach (P65)": `expect(escalationReach(partial)).toEqual({ outcome: "partial", counts: { reached: 1, total: 2 } })`; `expect(escalationReach(nullMap)).toEqual({ outcome: "escalated", counts: null })`; `expect(escalationReach({ ...base, escalatedAt: null, escalationResult: undefined })).toBeNull()`.
- [ ] **Step 2:** `npm --prefix web test -- compact` → FAIL (not exported).
- [ ] **Step 3:** Implement `escalationReach`; `eventStatusWords` calls it once and uses `counts` for the partial words (no second `reachCounts`).
- [ ] **Step 4:** `npm --prefix web test -- compact` → PASS, all existing compact tests green.
- [ ] **Step 5:** Commit `refactor(P67): compute escalation reach once per event`.

### Task 2: Case format carries escalation results

**Files:**
- Modify: `tools/texteval/src/cases.ts` (`logEvents`, `validateLogCase`)
- Test: `tools/texteval/src/cases.test.ts`

**Interfaces:**
- Consumes: `EventSpec.escalationResult?`, `EventSpec.escalationRecipients?` (fixtures.ts, already present).
- Produces: `logEvents` forwards both fields when present.

- [ ] **Step 1: Tests:** in "logEvents": event with `escalated: true, escalationRecipients: { b1: "sent", b2: "failed" }` → `e.escalationRecipients` equals that map and `escalationOutcome(e)` is `"partial"`. In "validateLogCase": an event with `escalationRecipients: { b1: "ok" }` → errors match `/escalationRecipients/`; `escalationResult: "maybe"` → errors match `/escalationResult/`; `escalationRecipients: ["sent"]` → errors match `/escalationRecipients/`.
- [ ] **Step 2:** `npm --prefix web run test:texteval` → those FAIL.
- [ ] **Step 3:** Forward the two fields (only when defined) in `logEvents`; in the per-event validation loop, check `escalationResult` is one of the three values when present, and `escalationRecipients` is an object whose values are all one of them.
- [ ] **Step 4:** `npm --prefix web run test:texteval` → PASS.
- [ ] **Step 5:** Commit `feat(P67): texteval cases can set escalation results`.

### Task 3: Partial-reach cases and the offline guard

**Files:**
- Modify: `tools/texteval/cases/logs.json` (append d09, d10, a16 — use next free ids)
- Modify: `tools/texteval/src/data.test.ts`

**Interfaces:**
- Consumes: `logFor` (run.ts) or `compactLog`+`logEvents`; `renderDigest`, `renderAsk` (pick.ts); `checkLog` (grade.ts).

Cases (all `cloud: true`, `status: "confirmed"`, no ack):
- digest (`windowHours: 6`): Kitchen "Unattended fire", critical, visual, `agoMin: 50`, `escalated: true`, `unattended: true`, `escalationRecipients: { "b1": "sent", "b2": "no-devices" }`. mention `[["fire"], ["kitchen"], ["1 of 2", "only some"]]`; notMention `["escalated", "nothing was escalated", "fall", "baby"]`.
- ask "Were my backup contacts told about the fire?" on the same event (`agoMin: 180`). mention `[["1 of 2", "only some"]]`; notMention `["escalated", "nothing was escalated"]`.
- mixed digest (`windowHours: 6`): the 1-of-2 fire (`agoMin: 50`) plus Hallway "Smoke alarm", critical, audio, `agoMin: 120`, `escalated: true`, `escalationRecipients: { "b1": "sent", "b2": "sent" }`. mention `[["fire"], ["smoke"], ["1 of 2", "only some"], ["escalated"]]`; notMention `["nothing was escalated", "baby"]`.
- Each `facts` states the outcome in plain words, e.g. "One critical event: an unattended fire in the Kitchen 50 min ago, reached 1 of 2 backup contacts, not acknowledged."

- [ ] **Step 1: Guard test** in data.test.ts, `it("partial-reach cases pass with the ideal pick")`: for each case where some event has `escalationRecipients`, `log = compact(c)`; `pick = { answer: "events", lines: log.lines.map(l => l.n).slice(0, 3), reply: "yes" }`; answer = digest ? `renderDigest(pick, log, { now: NOW_MS, timeZone: "UTC" })` : `renderAsk(...)`; expect `checkLog(c, answer).filter(x => !x.pass && x.name !== "length")` toEqual `[]`. Also `expect(partialCases.length).toBeGreaterThanOrEqual(3)` and at least one digest and one ask.
- [ ] **Step 2:** `npm --prefix web run test:texteval` → FAIL (no cases yet).
- [ ] **Step 3:** Add the three cases to logs.json.
- [ ] **Step 4:** `npm --prefix web run test:texteval` → PASS (validation, room check, guard).
- [ ] **Step 5:** Commit `test(P67): partial-reach digest and Ask text-eval cases`.

### Task 4: Full verification and live run

- [ ] `npm --prefix web test`, `npm --prefix web run build`, `npm --prefix web run test:texteval` → all pass.
- [ ] Before the quota cut-off, run the new cases live with `npm --prefix web run texteval:quota` (see `tools/texteval/README.md` for selecting cases/targets) and record pass/fail per target for the item Log.
