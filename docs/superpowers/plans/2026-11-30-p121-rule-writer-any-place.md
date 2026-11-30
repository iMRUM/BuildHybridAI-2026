# P121 Rule writer understands any place — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The plain-English rule writer accepts rules for any watched place (beach, field, classroom) while still rejecting gibberish and non-sensing requests.

**Architecture:** Wording-only change to `ruleWriterPrompt` in `web/src/inference/text/rulePrompt.ts`; schemas, the `rooms` field and `writeRule.ts` mapping stay. Proven by prompt-text unit tests and a live texteval run (Nano + cloud) with a new outdoor household.

**Tech Stack:** TypeScript, Vitest, Firebase AI Logic, `tools/texteval` (Vite page).

**Spec:** `docs/superpowers/specs/2026-11-30-p121-rule-writer-any-place-design.md`

## Global Constraints

- Detection prompts (`web/src/inference/router`, `web/src/inference/cloud`) unchanged.
- `RULE_DRAFT_JSON_SCHEMA`, `ruleDraftCloudSchema()` and the `rooms` field name unchanged.
- UI and prompts in English; no em dashes needed in prompt text.
- Cloud eval calls bill `hearthguard-2026` (no quota project exists any more).
- Deploy Hosting only from master, then check the live bundle.

## Review Focus

1. Weather at a remote place ("tell me if it rains in Paris", "surf forecast tomorrow") must stay `understood: false` even with outdoor wording: add an outdoor-household forecast reject case (Task 2).
2. A home household's sentences (sofa → Living room, stove → Kitchen) still map rooms: covered by the 48 existing cases rerun in Task 3.
3. Empty place list: prompt says "(no places set up yet)" (Task 1 test).
4. Sentence naming no place on an outdoor household: `rooms: []` / "all" still means every place (Task 2 case with `rooms: "all"`).
5. Prompt injection inside `<sentence>` unchanged in behaviour (existing cap test holds).

---

### Task 1: Reword the prompt

**Files:**
- Modify: `web/src/inference/text/rulePrompt.ts:12-22`
- Test: `web/src/inference/text/rulePrompt.test.ts`

**Interfaces:** `ruleWriterPrompt(sentence: string, rooms: string[]): string` unchanged signature.

- [ ] **Step 1: Write the failing test** in `describe("ruleWriterPrompt")`, named `"speaks of any watched place, not only a home (P121)"`:

```ts
const p = ruleWriterPrompt("x", ["Beach", "Classroom"]);
for (const s of ["home owner", "in a home", "Rooms in this home", "the whole home", "home-safety monitor"]) expect(p).not.toContain(s);
expect(p).toContain("Places watched here (rooms or areas):\n- Beach\n- Classroom");
expect(p).toContain("indoors or outdoors");
expect(p).toContain("covers every place");
expect(ruleWriterPrompt("x", [])).toContain("(no places set up yet)");
```

- [ ] **Step 2: Run** `cd web && npx vitest run src/inference/text/rulePrompt.test.ts` — expect FAIL on "home owner".
- [ ] **Step 3: Implement.** Opening line: `"You turn one sentence from a person who watches a place they care about (a home, a beach, a field, a classroom…) into a rule for Hearthguard, a private AI camera with cameras and microphones."` Header `Places watched here (rooms or areas):`; empty `(no places set up yet)`. `understood`: `"true if the sentence describes something a camera could see or a microphone could hear at one of these places, indoors or outdoors; false for anything else: …"` keeping the existing reject list, and changing its tail to "things no camera or microphone there can sense (the weather forecast, …)". `rooms` line: "…use an empty list: the rule then covers every place."
- [ ] **Step 4: Run** the same file — PASS (existing tests too).
- [ ] **Step 5: Commit** `feat(P121): rule writer prompt covers any watched place`.

### Task 2: Outdoor eval cases

**Files:**
- Modify: `tools/texteval/cases/homes.json`, `tools/texteval/cases/rules.json`
- Test: `tools/texteval/src/data.test.ts` (existing `validateAll`)

- [ ] **Step 1:** Add household `outdoor`: sources `beach-cam` (Beach, rtsp, video+audio), `field-cam` (Field, webrtc, video), `class-cam` (Classroom, local, video+audio).
- [ ] **Step 2:** Append cases tagged `p121-outdoor`, home `outdoor`:
  - r49 "tell me if big waves crash over the beach" → ok, visual, rooms ["Beach"], include push, exclude siren/escalate.
  - r50 "let me know if deer get into the field" → ok, visual, rooms ["Field"], include push.
  - r51 "alert me if someone collapses in the classroom" → ok, visual, rooms ["Classroom"], include push.
  - r52 "tell me if a dog barks" → ok, audio, rooms "all", include push, exclude sound:bark.
  - r53 "qwpo zzkx lllp" → ok false.
  - r54 "what is the surf forecast for tomorrow?" → ok false.
- [ ] **Step 3: Run** `npm --prefix web run test:texteval` — PASS.
- [ ] **Step 4: Commit** `test(P121): outdoor rule-writer eval cases`.

### Task 3: Live run, before and after

- [ ] **Step 1: Baseline.** Swap in master's prompt with `git show master:web/src/inference/text/rulePrompt.ts > web/src/inference/text/rulePrompt.ts` (never stash; restore afterwards with `git checkout HEAD -- web/src/inference/text/rulePrompt.ts`). Run the rules suite on nano and cloud (`npm --prefix web run texteval`, "main project" ticked, `TEXTEVAL_ENV_DIR=<main checkout>/web`), Download JSON to `tools/texteval/results/2026-11-30-p121-before.json`.
- [ ] **Step 2: After.** Restore the new prompt; same run → `2026-11-30-p121-after.json`.
- [ ] **Step 3: Check.** After: r49-r54 pass on the cloud and on Nano (if Nano is ready); r01-r48 no new fails versus before. If a new fail appears, adjust wording in Task 1 and rerun.
- [ ] **Step 4: Commit** results `test(P121): live texteval before/after`.

### Task 4: Full suite

- [ ] `cd web && npm test` — all pass; `npm run build` succeeds. Deploy is done after merge to master (`/pick done` → finishing), then check the live bundle contains `Places watched here`.
