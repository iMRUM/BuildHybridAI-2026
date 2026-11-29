# P88 New-rule flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the owner's four new-rule changes (Generate, Surprise me, Advanced, Custom first) and every applied critique fix from the spec.

**Architecture:** All changes sit in `web/src/ui/hub/rules/` plus one CSS rule in `web/src/styles.css`. Small pure helpers come first (summaries, long action wording, failure cause). Then `CustomEditor` gets the restructured pre-draft, card and failure states, then a `SurpriseCard`. Last, `RulesDrawer` wires the default tab, Cancel guard and "Added" status.

**Tech Stack:** React 18 + TypeScript, Vitest + Testing Library (`cd web && npm test`).

**Spec:** `docs/superpowers/specs/2026-11-29-p88-new-rule-flow-design.md`

## Global Constraints

- Touch only `web/src/ui/hub/rules/` and the `.banner` rule in `web/src/styles.css`. No changes in `web/src/rules/` or `web/src/ui/shell/` (P83 owns shell).
- UI copy is English, sentence case, no all-caps. No third-party icons: the shuffle icon is an inline SVG defined in the rules folder.
- Fixed copy: "Generate", "Generating…", "Generate again", "Surprise me", "Advanced", "Add rule", "Make it my own", "Added <name>.", "Every rule in the collection is already in use.", "Gemini is drafting your rule…", "Out of date. Generate again to update it.", "Gemini couldn't be reached. Your sentence is in Advanced below: pick where and what happens, then save."
- No hosting deploy without the owner's OK.
- Setup in this worktree: `cd web && npm ci` (never symlink node_modules).

## Review Focus

1. **Surprise me with exactly one unused rule:** pressing again shows the same rule (no crash, no blank card). Test in Task 3.
2. **Surprise me after Add:** the rule just added never comes back (the `unused` list shrinks). Test in Task 4.
3. **Generate again while busy, or with an empty box:** no second call. The existing test stays green with the `aria-disabled` button. Task 2.
4. **Failure after a draft card existed:** the old card stays, the message shows, and Advanced holds the sentence. Test in Task 2.
5. **Cancel on an untouched new rule:** it leaves at once with no "Discard?" prompt. Test in Task 4.

---

### Task 1: Helpers — summaries, long actions, failure cause, CSS

**Files:**
- Create: `web/src/ui/hub/rules/collectionSummary.ts`, `web/src/ui/hub/rules/collectionSummary.test.ts`
- Modify: `web/src/ui/hub/rules/describe.ts`, `describe.test.ts`, `writeRule.ts`, `writeRule.test.ts`, `rules.css`, `web/src/styles.css:240`

**Interfaces:**
- Produces: `COLLECTION_SUMMARY: Record<string, string>` and `collectionSummary(id: string): string` (the map entry). `describeActions(actions, uploads, long?: boolean)`: with `long`, push → "Push to phones", siren → "Siren on the hub", escalate → "Escalate to backup contacts", sound → "Play <name> on <TARGET_LONG>", joined with ", ". `WriteResult` failure becomes `{ ok: false; message: string; cause: "unreachable" | "unparsed" | "cap" }`. `UNREACHABLE_MESSAGE` is the exported fixed "Gemini couldn't be reached…" copy.

- [ ] Step 1: Write failing tests:
  - `collectionSummary.test.ts`: "every built-in has a summary" (`BUILTIN_IDS.every(id => COLLECTION_SUMMARY[id]?.length > 0)`), each summary ≤ 90 chars and ending with ".".
  - `describe.test.ts`: `describeActions([{type:"push"},{type:"siren"}], [], true)` → `"Push to phones, Siren on the hub"`. The short form is unchanged.
  - `writeRule.test.ts`: an assistant that throws → `cause: "unreachable"`, `message: UNREACHABLE_MESSAGE`. Invalid JSON → `cause: "unparsed"` with the existing failMessage text. `CapReachedError` → `cause: "cap"`.
- [ ] Step 2: Run `cd web && npx vitest run src/ui/hub/rules` and confirm the new tests FAIL.
- [ ] Step 3: Implement.
  - Summaries: unattended-fire "Fire or smoke, and nobody has been in the room for a while."; fire-attended "Fire or smoke while people are in the room."; person-fallen "Someone has fallen and stays on the floor."; stove-left-on "A stove burner is on and nobody has been in the room for a while."; smoke-alarm "A smoke alarm beeping."; baby-crying "A baby crying."; glass-breaking "Glass breaking, or a loud crash."; call-for-help "Someone calling for help."
  - CSS:
    - `styles.css`: add `.banner button.primary { color: var(--accent-fg); }` right after `.banner button`.
    - `rules.css`: `.field.rule-describe { padding: var(--s3); }`.
- [ ] Step 4: Run the same command and confirm it PASSES. Then run the full `npm test` and confirm it is green.
- [ ] Step 5: Commit `feat(P88): collection summaries, long action wording, writer failure cause`.

### Task 2: CustomEditor — Generate, hierarchy, Advanced, recovery, drafting state

**Files:** Modify `web/src/ui/hub/rules/CustomEditor.tsx`, `CustomEditor.test.tsx`, `rules.css`

**Interfaces:**
- Consumes: Task 1's `WriteResult.cause`, `UNREACHABLE_MESSAGE`, `describeActions(…, true)`.
- Produces: a new prop `onCancel?: () => void` (Cancel calls it, falling back to `onDone`). For Task 3, a render slot for the Surprise card under the button row: prop `surprise?: ReactNode`, and the editor exposes `fillSentence(text)` through the prop `sentenceRef?: React.MutableRefObject<((t: string) => void) | null>`.

Behaviour (new rule with a writer, `folded`):
- The button reads "Generate" ("Generating…" while busy; "Generate again" once a card exists). It is `className="primary"` until a card exists, then secondary. While busy it uses `aria-disabled="true"` (not `disabled`) and the click is ignored, so focus stays on it.
- Ctrl/Cmd+Enter in the box runs Generate.
- While generating: a `role="status"` placeholder card reads "Gemini is drafting your rule…". The previous card is kept until a new draft arrives (do not clear `written` on start). When a draft arrives, focus moves to the card heading (`tabIndex={-1}`).
- The fold's summary is "Advanced". It is a controlled `<details open={advancedOpen}>` (it opens on failure).
- Advanced's sentence label is "What should Hearthguard watch for?" (the same as the box). Ids stay distinct.
- Before a card exists: no test panel and no bottom Save unless Advanced is open. The bottom Save shows only while Advanced is open. The test panel shows only in the card, or inside the open Advanced once `d.detect` is non-empty.
- On failure with `cause` "unreachable" or "unparsed": `setDetect(describe.trim())` (the name follows unless touched), open Advanced, show the message. "cap" only shows the message.
- Box edited after a card exists (`describe !== lastGenerated`): the card shows "Out of date. Generate again to update it." and its Save is disabled.
- Generate again keeps fields the user changed in Advanced since the last draft. Track a `Set<keyof CustomRuleInput>` of touched keys, cleared on each applied draft. Merge `{...r.draft, ...pick(d, touched)}`.
- The "Enabled" switch is hidden when `rule === null`. New rules save `enabled: true`.
- The card's line uses `describeActions(draft.actions, uploads, true)`.

- [ ] Step 1: Update and add tests in `CustomEditor.test.tsx`:
  - Rename the button matchers to "Generate".
  - "Change the details" becomes "Advanced".
  - Pre-draft: the bottom "Save rule" and the test slot are absent until Advanced is opened.
  - Generate is primary, then "Generate again" after a card.
  - Busy: the button has `aria-disabled="true"`, the status shows "Gemini is drafting your rule…", and a second click makes no second call.
  - Unreachable failure: Advanced is open, its sentence field holds the typed sentence, and the alert reads `UNREACHABLE_MESSAGE`.
  - A failure after a card leaves the card in place.
  - Editing the box after a card shows "Out of date…" and the card's Save is disabled.
  - Severity changed in Advanced survives Generate again.
  - Ctrl+Enter calls the writer.
  - No "Enabled" switch on a new rule; it is present when editing.
  - The card shows "Push to phones".
  - Cancel calls `onCancel`.
  - The sentence label query is ambiguous now, so use `getAllByLabelText(...)[0]` for the box. Editor-mode tests (no writer) keep `getByLabelText`.
- [ ] Step 2: Run `npx vitest run src/ui/hub/rules/CustomEditor.test.tsx` and confirm the new tests FAIL.
- [ ] Step 3: Implement it in `CustomEditor.tsx` as described (CSS: `.rule-card.stale` muted note; `.rule-card.drafting` with the card styles at reduced opacity, no animation beyond opacity).
- [ ] Step 4: Run the file and confirm it PASSES. Then run the full rules folder.
- [ ] Step 5: Commit `feat(P88): Generate, Advanced, failure recovery and drafting state in the rule box`.

### Task 3: Surprise me card

**Files:** Create `web/src/ui/hub/rules/SurpriseMe.tsx`, `SurpriseMe.test.tsx`. Modify `CustomEditor.tsx` (button placement), `rules.css`.

**Interfaces:**
- Consumes: `collectionSummary`, `SEVERITY_LABEL`, Task 2's `surprise` slot and `sentenceRef`.
- Produces: `useSurprise(unused: BuiltinRule[]): { current: BuiltinRule | null; next(): void; clear(): void }`. It is a shuffled cycle over `unused` ids with no repeat until all have been shown; it skips ids no longer in `unused`. `<SurpriseButton disabled onClick/>` shows the shuffle SVG plus "Surprise me" (secondary); when `unused` is empty it is `disabled` with `title` and an adjacent hint "Every rule in the collection is already in use.". `<SurpriseCard rule summary onAdd(id): Promise<void> onOwn(text) />` shows the name, summary, where-badge ("On this laptop" for visual / "Cloud (sound)" for audio), severity, "Add rule" (primary, "Adding…" while busy, error alert on reject) and "Make it my own" (`className="link"`). `CustomEditor` gets the props `collection?: BuiltinRule[]` and `onAddCollection?: (id: string) => Promise<void>`. The button sits next to Generate only when `folded && collection`.

- [ ] Step 1: Write the failing tests in `SurpriseMe.test.tsx`:
  - The cycle over 3 rules shows all 3 before any repeat (seed `Math.random` via `vi.spyOn`).
  - With one rule, pressing twice shows it both times.
  - A rule removed from `unused` is never shown.
  - An empty list leaves the button disabled with the hint.
  - "Add rule" calls `onAdd(id)`.
  - "Make it my own" puts the summary in the box (through CustomEditor) and the card disappears.
  - It never offers an enabled rule (pass only `unused`; assert in Task 4).
- [ ] Step 2: Run `npx vitest run src/ui/hub/rules/SurpriseMe.test.tsx` and confirm it FAILS.
- [ ] Step 3: Implement it (the shuffle icon is a 16px inline SVG with two crossing arrows, `aria-hidden`).
- [ ] Step 4: Run it and confirm it PASSES.
- [ ] Step 5: Commit `feat(P88): Surprise me shows an unused collection rule`.

### Task 4: RulesDrawer — Custom first, Cancel guard, Added status, row summaries, focus

**Files:** Modify `web/src/ui/hub/rules/RulesDrawer.tsx`, `RulesDrawer.test.tsx`, `CollectionPicker.tsx`, `pickers.test.tsx` (if collection rows are tested there).

**Interfaces:** Consumes `CustomEditor`'s `onCancel`, `collection`, `onAddCollection`; `collectionSummary`.

Behaviour:
- `openNew` always sets the "custom" tab.
- `NewRuleTabs` order: Custom, then From the rules collection.
- Remove the "Every rule in the collection is already in use." line from the custom branch.
- On the new view, focus goes to the box (`#rule-describe`) instead of the heading. Other views keep heading focus.
- `CustomEditor` gets `onCancel={() => leave("list")}`, `collection={unused}` and `onAddCollection`. Both the collection tab's Add and Surprise's Add run `setBuiltinOverride(id,{enabled:true})`, then `go("list")` and set an "Added <name>." notice (`role="status"` banner, cleared after 6 s or on the next view change).
- Collection rows show `collectionSummary(r.id)` under the name.

- [ ] Step 1: Update and add tests:
  - "+ New rule" opens on Custom even with unused rules.
  - Custom is the first radio.
  - No "already in use" line on the Custom tab.
  - Cancel with typed text shows "Discard your changes?"; an untouched Cancel goes straight to the list.
  - Add from the collection tab returns to the list with "Added Stove left on." and the rule is in Your rules.
  - Surprise → Add returns with the same notice, and the next Surprise never offers the added rule.
  - Collection rows show their summary.
  - The box has focus when New rule opens.
  - Existing tests that expected the collection tab by default are updated to the new default.
- [ ] Step 2: Run `npx vitest run src/ui/hub/rules/RulesDrawer.test.tsx` and confirm it FAILS.
- [ ] Step 3: Implement it.
- [ ] Step 4: Run the full `cd web && npm test` and `npm run build`, and confirm both are green.
- [ ] Step 5: Commit `feat(P88): new rule opens on Custom; Cancel guard; Added notice; collection summaries`.

### Task 5: Visual check (local) and critique disposition note

**Files:** Modify `docs/design/p88/critique.md` (add an "After" line with the screenshot paths), and add `docs/design/p88/after/*.png`.

- [ ] Step 1: Run the app locally (`cd web && npm run dev`; it needs `web/.env.local`, so ask the owner to copy it with `!` if it is missing). In Chrome, open the demo, then Rules → + New rule. Check, at 1440x900 and 1280x800: pre-draft, drafting, card, stale card, failure with Advanced open, Surprise card, collection tab, and the "Keep editing" contrast. Save screenshots to `docs/design/p88/after/`.
- [ ] Step 2: Fix anything the look shows, rerun `npm test`, and commit `docs(P88): after screenshots`.
- [ ] Step 3: Ask the owner before deploying hosting for the hosted-demo check.
