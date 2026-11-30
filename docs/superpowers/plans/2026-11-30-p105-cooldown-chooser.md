# P105 Cooldown Chooser Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the custom-rule form's "Cooldown (seconds)" box with a two-radio chooser: "Default for <alert type>: <duration in words>" or "Custom" (number + unit).

**Architecture:** Per-severity defaults and duration helpers live in the rules layer (`web/src/rules/`). A small controlled `CooldownChooser` component renders the radios; `CustomEditor` holds the choice and derives `cooldownSec`. The rule writer drafts the alert type's default when the sentence states no cooldown.

**Tech Stack:** TypeScript, React, Vitest + Testing Library (`cd web && npm test`).

**Spec:** `docs/superpowers/specs/2026-11-30-p105-cooldown-chooser-design.md`

## Global Constraints

- Defaults: Critical 60 s ("1 minute"), Warning 300 s ("5 minutes"), Info 1800 s ("30 minutes").
- `cooldownSec` stays whole seconds, 0 to `MAX_COOLDOWN_SEC` (86 400). No data-model or Firestore rules change.
- Built-ins (`BuiltinEditor.tsx`) unchanged.
- Copy is English, sentence case, no codes; severity names from `SEVERITY_LABEL`.
- Existing rules' stored values never change unless the user changes them.
- The worktree has no `web/node_modules`: run `npm ci` in `web/` (never symlink the root's).
- Ask choices and approvals with `AskUserQuestion`. At finishing, run `/pick done P105` first. No new worktree.

## Review Focus

1. Custom amount empty, negative, or not a whole number of seconds (e.g. "0.5" seconds) → field error, Save disabled. (Task 3 test)
2. Custom total over 24 hours (e.g. 25 hours) → field error. (Task 3 test)
3. An existing rule whose cooldown equals its type's default opens on Default, and Save with no edits sends no patch. (Task 3 test)
4. Generate again keeps a cooldown the user set by hand (Custom) instead of the draft's. (Task 3 test)
5. A rule with cooldown 0 opens as "Custom 0 seconds". (Task 1 `splitDuration(0)` test + Task 3)

---

### Task 1: Defaults and duration helpers

**Files:**
- Modify: `web/src/rules/model.ts` (next to `MAX_COOLDOWN_SEC`)
- Create: `web/src/rules/duration.ts`, `web/src/rules/duration.test.ts`
- Modify: `web/src/ui/hub/rules/draft.ts` (`newDraft` cooldown), `web/src/ui/hub/rules/draft.test.ts` if it pins 30

**Interfaces:**
- Produces (model.ts): `export const DEFAULT_COOLDOWN_SEC: Record<Severity, number> = { critical: 60, warning: 300, info: 1800 };`
- Produces (duration.ts):
  - `export type DurationUnit = "seconds" | "minutes" | "hours";`
  - `export const UNIT_SEC: Record<DurationUnit, number>` (1, 60, 3600)
  - `splitDuration(sec: number): { amount: number; unit: DurationUnit }`: largest unit dividing `sec` exactly; 0 → `{0, "seconds"}`.
  - `durationWords(sec: number): string`: singular/plural, mixed when not exact: 60 → "1 minute", 300 → "5 minutes", 1800 → "30 minutes", 3600 → "1 hour", 86400 → "24 hours", 90 → "1 minute 30 seconds", 5400 → "1 hour 30 minutes", 0 → "0 seconds".
  - `toSeconds(amount: string, unit: DurationUnit): number | null`: null when blank, not finite, negative, or the product is not a whole number. Range is checked by `validateCooldown`, not here.
- `newDraft().cooldownSec` becomes `DEFAULT_COOLDOWN_SEC.info`.

- [ ] **Step 1: Write failing tests** in `duration.test.ts`: each `durationWords` value above; `splitDuration(300)` → `{5,"minutes"}`, `(90)` → `{90,"seconds"}`, `(7200)` → `{2,"hours"}`, `(0)` → `{0,"seconds"}`; `toSeconds("10","minutes")` → 600, `("1.5","minutes")` → 90, `("0.5","seconds")` → null, `("","minutes")` → null, `("-1","seconds")` → null, `("abc","hours")` → null. In `draft.test.ts`: `newDraft().cooldownSec` is 1800.
- [ ] **Step 2: Run** `cd web && npx vitest run src/rules/duration.test.ts src/ui/hub/rules/draft.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(P105): per-type cooldown defaults and duration helpers`.

### Task 2: Rule writer drafts the type default

**Files:**
- Modify: `web/src/ui/hub/rules/writeRule.ts:31,68-72,129-137,176`, `web/src/inference/text/rulePrompt.ts:28`
- Test: `web/src/ui/hub/rules/writeRule.test.ts` (around 119-125, 193-203), `web/src/inference/text/rulePrompt.test.ts` if it pins the line

**Interfaces:**
- Consumes: `DEFAULT_COOLDOWN_SEC` (Task 1).
- Behaviour: when the model's cooldown is the 30 s fallback (or missing/unparseable) **and** the sentence states no cooldown (`STATED_COOLDOWN` does not match), the draft's `cooldownSec` is `DEFAULT_COOLDOWN_SEC[draft severity]`. A stated cooldown (including "every 30 seconds" → 30) or a model value other than 30 is kept. Clamp note unchanged.
- Prompt line 28 becomes: `- cooldownSec: seconds before the rule can fire again; 30 unless the sentence says how often (30 means "use the default for the alert type"), e.g. ...` keeping the examples.

- [ ] **Step 1: Update/write failing tests:** "tell me if the dog gets on the sofa" (info, 30) → 1800; same with severity "critical" → 60; missing `cooldownSec: "soon"` (info) → 1800; "every 30 seconds" → 30; "once an hour" → 3600; model 999999 → 86400 with note.
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/hub/rules/writeRule.test.ts src/inference/text`. Expected: FAIL on the 1800/60 cases.
- [ ] **Step 3: Implement** in `writeRule.ts` (severity is already parsed in the same function; resolve the default after it).
- [ ] **Step 4: Run** the same command plus `cd web && npm run test:texteval`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(P105): writer drafts the alert type's default cooldown`.

### Task 3: CooldownChooser in CustomEditor

**Files:**
- Create: `web/src/ui/hub/rules/CooldownChooser.tsx`
- Modify: `web/src/ui/hub/rules/CustomEditor.tsx` (state ~87, derive ~104-111, writer landing ~163, field ~383-396), `web/src/ui/hub/rules/rules.css`
- Test: `web/src/ui/hub/rules/CustomEditor.test.tsx` (update tests at ~54 and ~106; add new)

**Interfaces:**
- Consumes: Task 1 helpers, `SEVERITY_LABEL`, `validateCooldown`.
- Produces (CooldownChooser.tsx):
  - `export type CooldownChoice = { mode: "default" } | { mode: "custom"; amount: string; unit: DurationUnit };`
  - `export function choiceFor(sec: number, severity: Severity): CooldownChoice`: default when `sec === DEFAULT_COOLDOWN_SEC[severity]`, else custom from `splitDuration`.
  - `export function choiceSeconds(c: CooldownChoice, severity: Severity): number | null` (null when the custom amount is invalid).
  - `export function choiceError(c: CooldownChoice, severity: Severity): string | null`: "Enter a whole number of seconds" style message when `toSeconds` is null; "Choose up to 24 hours" when over `MAX_COOLDOWN_SEC`.
  - `export function CooldownChooser(props: { severity: Severity; value: CooldownChoice; onChange: (c: CooldownChoice) => void; error: string | null }): JSX.Element` — a `<fieldset>` with legend "Cooldown", radio "Default for {SEVERITY_LABEL[severity]}: {durationWords(...)}" and radio "Custom" with an amount input (aria-label "Custom cooldown") and unit `<select>` (aria-label "Unit"); both disabled unless Custom. Choosing Custom from Default pre-fills `splitDuration(DEFAULT_COOLDOWN_SEC[severity])`.
- CustomEditor: replace the `cooldown` string with `choice` state initialised `choiceFor(initial.cooldownSec, initial.severity)`; `draft.cooldownSec = choiceSeconds(...) ?? d.cooldownSec`; `valid` uses `choiceError`; `dirty` compares derived seconds to `initial.cooldownSec`. Editing the chooser adds `"cooldownSec"` to `touched`. Writer landing: `if (!kept.has("cooldownSec")) setChoice(choiceFor(draftIn.cooldownSec, draftIn.severity))`. Severity on Default needs no extra code (seconds are derived). Keep the field in `.rule-form-more`; the chooser may span the grid's full width.

- [ ] **Step 1: Write failing tests** in `CustomEditor.test.tsx`:
  - new rule: radio "Default for Info: 30 minutes" checked; type a sentence, Save → `createCustomRule` called with `cooldownSec: 1800`.
  - change Severity to Critical → label "Default for Critical: 1 minute"; Save → `cooldownSec: 60`.
  - pick Custom, amount "10", unit "minutes" → Save → `cooldownSec: 600`; then change Severity to Warning → still 600.
  - Custom amount "-1" → error shown, Save disabled (replaces the old "Cooldown (seconds)" -1 test); Custom "25" hours → "Choose up to 24 hours", Save disabled.
  - existing `cat` (info, 30 s) opens on Custom with amount 30 and unit seconds; change to 45 seconds → `updateCustomRule("c1", { cooldownSec: 45 })` (replaces the old 45 test).
  - existing rule with `cooldownSec: 1800`, info → Default checked; Save button disabled (no patch).
  - writer returns a draft with `cooldownSec: 3600` after the user hand-picked Custom 5 minutes → Custom stays 5 minutes; without the hand edit → Custom 1 hour.
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/hub/rules/CustomEditor.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** `CooldownChooser.tsx`, wire it into `CustomEditor.tsx`, minimal CSS (radio rows, inline amount + unit).
- [ ] **Step 4: Run** `cd web && npm test && npx tsc --noEmit -p .`. Expected: all pass, no type errors.
- [ ] **Step 5: Commit** `feat(P105): cooldown chooser in the custom-rule form`.

### Task 4: Impeccable critique and polish

**Files:** `web/src/ui/hub/rules/CooldownChooser.tsx`, `web/src/ui/hub/rules/rules.css`; notes in `docs/design/p105-cooldown-chooser-critique.md`

- [ ] **Step 1:** Run the app locally (`cd web && npm run dev` against emulators or the demo household), open the new-rule form's Advanced fold at desktop and phone widths, screenshot.
- [ ] **Step 2:** Invoke `impeccable:impeccable` (critique, then polish) on the chooser; apply material fixes only within the files above. Record findings and what was applied in the critique doc.
- [ ] **Step 3:** Run `cd web && npm test && npm run build`. Expected: pass.
- [ ] **Step 4: Commit** `style(P105): Impeccable polish for the cooldown chooser`.
