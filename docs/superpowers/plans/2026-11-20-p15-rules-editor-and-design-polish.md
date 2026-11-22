# P15 Rules Editor and Design Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A rules editor drawer on the hub (built-in toggles and edits, custom rule create/edit/delete, on-device "Test on a camera"), one shared visual system across every screen, and empty/loading/error states everywhere.

**Architecture:** Global tokens and shared component classes move to `web/src/styles.css`; shared `Loading`/`Empty`/`ErrorState` components live in `web/src/ui/shell/states.tsx`. The rules editor is a drawer inside `HubBody` (`web/src/ui/hub/rules/`), fed by a `useRules` hook and an injectable `RulesRepo`. The preview (`useRuleTest`) grabs one JPEG from a live source and runs the router's own one-question prompt through `onDeviceRunner`, without touching router code.

**Tech Stack:** Vite + React 19 + TypeScript, react-router, Firebase JS SDK (Firestore, AI Logic), Vitest + Testing Library, Firebase emulators.

**Spec:** `docs/superpowers/specs/2026-11-20-p15-rules-editor-and-design-polish-design.md`

**Session instructions:** You are already in this item's isolated worktree (`.worktrees/P15`); do not create another worktree. When you reach `superpowers:finishing-a-development-branch`, run `/pick done P15` first.

## Global Constraints

- English UI copy; plain, calm, specific. No third-party media, logos, fonts or icon fonts; icons are inline SVG drawn here.
- No browser `confirm()`/`alert()`/`prompt()` anywhere.
- No changes under `web/src/inference/` or `web/src/triggers/` (import only; deep imports of `inference/router/devicePrompt.ts` and `deviceModel.ts`).
- Outside `web/src/ui`, only: `web/src/styles.css`; `web/src/rules/rulesRepo.ts` (append `resetBuiltinOverride`; `watchRules` gains an optional trailing `onError?: (e: Error) => void`); `web/src/household/HouseholdError.tsx` (render via `ErrorState`); `web/test/rules.emulator.test.ts`.
- The preview never writes to Firestore, never creates events, never uploads; no cloud fallback.
- The editor never navigates away from `/hub`.
- Phone tap targets ≥ 44 px; hub `.compact` buttons 36 px.
- Light and dark mode both supported via `prefers-color-scheme`.
- Gates per task: `cd web && npx vitest run <files>`; at the end `npm test`, `npm run build`, `npm run test:rules`.

## Review Focus

1. **A rule's sources list names a source that was removed** → rows show "removed source", the picker keeps it as an unchecked-able chip so saving doesn't silently drop or crash. Test in Task 3 (`SourcesPicker shows unknown ids as "removed source"`).
2. **Switching a custom rule from visual to audio after picking cameras** → the picker resets to `"all"` so a mic rule doesn't keep camera ids. Test in Task 5.
3. **A toggle write fails (offline / denied)** → the switch reverts and an inline error appears. Test in Task 4.
4. **Pressing Test twice, or unmounting mid-test** → one call in flight; a late result after unmount is dropped and the object URL revoked. Test in Task 6.
5. **Removing "Push" while "Escalate" is checked** → escalate is removed too (escalation without push means nobody was alerted first). Test in Task 3.

---

### Task 1: Visual system and state components

**Files:**
- Modify: `web/src/styles.css` (tokens + shared classes, per spec §5.1)
- Modify: `web/src/ui/hub/hub.css` (delete the token block and `.sr-only`, `.pill`, button rules now in styles.css; keep layout/tile/timeline rules)
- Create: `web/src/ui/shell/states.tsx`
- Modify: `web/src/household/HouseholdError.tsx`
- Test: `web/src/ui/shell/states.test.tsx`

**Interfaces:**
- Produces: `Loading({ label }: { label: string })`, `Empty({ title, hint?, action? }: { title: string; hint?: string; action?: { label: string; onClick: () => void } })`, `ErrorState({ message, onRetry, title? }: { message: string; onRetry?: () => void; title?: string })`. CSS classes: `.primary .danger .link .icon .compact`, `.field` (`.field-hint`, `.field-error`), `.switch`, `.chips`/`.chip`, `.segmented`, `.card .panel .drawer`, `.banner.info/.warn/.error`, `.pill .badge`, `.sev-info/.sev-warning/.sev-critical`, `.where-device/.where-cloud`, `.sr-only`, `.state-empty`, `.spinner`. Tokens `--s1..--s6`, `--r-sm --r-md --r-pill`, `--t-sm --t-md --t-lg --t-xl`, `--ok --warn --crit --cloud --device --tile-bg --warn-bg --error-bg --info-bg --accent-fg --shadow-panel`.

- [ ] **Step 1: Write failing tests** in `states.test.tsx`: `Loading` renders `role="status"` with the label; `Empty` renders title, hint and calls `action.onClick` on its button; `ErrorState` renders `role="alert"` with message and calls `onRetry` on "Retry", and has no button without `onRetry`; `HouseholdError` still renders `HOUSEHOLD_ERROR_TEXT[kind]` with `title={message}` (existing tests must also pass).
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/shell/states.test.tsx` → FAIL (module not found).
- [ ] **Step 3: Implement** `states.tsx`; rewrite `HouseholdError` as `<ErrorState message={HOUSEHOLD_ERROR_TEXT[kind]} />` wrapped so the tooltip `title` stays; add tokens and classes to `styles.css`; prune `hub.css`.
- [ ] **Step 4: Run** `npx vitest run src/ui src/household` → PASS; `npm run build` → no type errors.
- [ ] **Step 5: Commit** `feat(p15): shared visual system and state components`.

### Task 2: Repo additions and `useRules`

**Files:**
- Modify: `web/src/rules/rulesRepo.ts` (append `resetBuiltinOverride`; `watchRules` optional `onError`)
- Create: `web/src/ui/hub/rules/useRules.ts`, `web/src/ui/hub/rules/rulesRepoPort.ts`
- Test: `web/src/ui/hub/rules/useRules.test.tsx`, `web/test/rules.emulator.test.ts` (add cases)

**Interfaces:**
- Produces:
  - `resetBuiltinOverride(db: Firestore, hid: string, id: string): Promise<void>` — throws `unknown built-in: <id>` for non-built-ins; `deleteDoc` of `rules/{id}`.
  - `watchRules(db, hid, cb, onError?: (e: Error) => void): Unsubscribe`.
  - `type RulesState = { status: "loading" } | { status: "ready"; rules: Rule[] } | { status: "error"; message: string; retry: () => void }`.
  - `useRules(hid: string, watch?: typeof watchRules): RulesState`.
  - `type RulesRepo = { setBuiltinOverride(id: string, patch: Omit<BuiltinOverride,"kind">): Promise<void>; resetBuiltinOverride(id: string): Promise<void>; createCustomRule(input: CustomRuleInput): Promise<string>; updateCustomRule(id: string, patch: Partial<CustomRuleInput>): Promise<void>; deleteCustomRule(id: string): Promise<void> }` and `firebaseRulesRepo(hid: string): RulesRepo` in `rulesRepoPort.ts`.

- [ ] **Step 1: Write failing tests.** Emulator: `resetBuiltinOverride restores the default` — `setBuiltinOverride(db,hid,"baby-crying",{enabled:false, cooldownSec: 10})`, then reset, then `listRules` → baby-crying `enabled === true` and `cooldownSec === 300`; `resetBuiltinOverride rejects a custom id` → rejects `/unknown built-in/`. Unit: `useRules` goes loading → ready with the rules the fake watch emits; on the fake's `onError(new Error("denied"))` → `{status:"error", message:"denied"}`, and `retry()` re-subscribes (fake called twice).
- [ ] **Step 2: Run** `npx vitest run src/ui/hub/rules/useRules.test.tsx` → FAIL.
- [ ] **Step 3: Implement** the repo changes and the hook (pattern: `useEvents` in `ui/hub/useEvents.ts`).
- [ ] **Step 4: Run** unit test → PASS; `npm run test:rules` → PASS (includes new emulator cases).
- [ ] **Step 5: Commit** `feat(p15): resetBuiltinOverride, watchRules onError, useRules`.

### Task 3: Sources and actions pickers

**Files:**
- Create: `web/src/ui/hub/rules/SourcesPicker.tsx`, `web/src/ui/hub/rules/ActionsPicker.tsx`, `web/src/ui/hub/rules/rules.css`, `web/src/ui/hub/rules/describe.ts`
- Test: `web/src/ui/hub/rules/pickers.test.tsx`, `web/src/ui/hub/rules/describe.test.ts`

**Interfaces:**
- Consumes: `Source`, `SourceSelector`, `Action`, `Modality`, `BUILTIN_SOUNDS`, `SOUND_TARGETS`, `MAX_ACTIONS` from `rules/model`; `SoundDoc` from `actions/soundsRepo`.
- Produces:
  - `SourcesPicker({ modality, sources, value, onChange }: { modality: Modality; sources: Source[]; value: SourceSelector; onChange: (v: SourceSelector) => void })`.
  - `ActionsPicker({ value, onChange, uploads, onPreview? }: { value: Action[]; onChange: (a: Action[]) => void; uploads: SoundDoc[]; onPreview?: (sound: string) => void })`.
  - `describeSources(sel: SourceSelector, modality: Modality, sources: Source[]): string` — `"All cameras"` / `"All mics"` / names joined `", "`, unknown ids → `"removed source"`.
  - `describeActions(actions: Action[], uploads: SoundDoc[]): string` — e.g. `"push · siren · escalate"`, `"sound: bark on detecting device"`; uploads by name; `"no actions"` when empty.

- [ ] **Step 1: Write failing tests.**
  - `SourcesPicker filters by modality` (a video-only source is not offered for `audio`).
  - `choosing a source replaces "all"; clearing the last restores "all"` (`onChange` called with `["s1"]`, then `"all"`).
  - `SourcesPicker shows unknown ids as "removed source"` and unchecking it calls `onChange` without that id.
  - `ActionsPicker toggles push/siren`; `escalate is disabled without push`; `unchecking push also removes escalate`.
  - `adds a sound row defaulting to {sound:"bark", on:"detecting"}`, changes its sound to an upload id and target to `hub`, removes it; `"Add sound" disabled at MAX_ACTIONS`.
  - `describeSources` and `describeActions` cases above.
- [ ] **Step 2: Run** `npx vitest run src/ui/hub/rules` → FAIL.
- [ ] **Step 3: Implement.** Chips are `<label class="chip"><input type="checkbox">…</label>`; "play on" labels: `detecting` → "the device that saw it", `hub` → "the hub", `all` → "every device".
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(p15): source and action pickers`.

### Task 4: Rules drawer, list, toggles, built-in editor, hub entry

**Files:**
- Create: `web/src/ui/hub/rules/RulesDrawer.tsx`, `web/src/ui/hub/rules/RuleRow.tsx`, `web/src/ui/hub/rules/BuiltinEditor.tsx`
- Modify: `web/src/ui/hub/HubScreen.tsx` (Rules button in the top area and in the no-sources empty state; drawer mount; new optional deps `rulesRepo?: RulesRepo`)
- Test: `web/src/ui/hub/rules/RulesDrawer.test.tsx`

**Interfaces:**
- Consumes: Task 2 `RulesState`, `RulesRepo`; Task 3 pickers and describers; Task 1 states.
- Produces: `RulesDrawer({ state, repo, sources, liveSources, uploads, player?, nano, onClose }: { state: RulesState; repo: RulesRepo; sources: Source[]; liveSources: LiveSource[]; uploads: SoundDoc[]; player?: SoundPlayer; nano: HubModelStatus; onClose: () => void })`. Internal view state: `{ view: "list" } | { view: "builtin"; id } | { view: "custom"; id: string | null }`.

- [ ] **Step 1: Write failing tests.**
  - lists built-ins under "Built-in" and customs under "Your rules"; empty custom list shows `Empty` with "New rule".
  - loading and error states (`ErrorState` with Retry calling `state.retry`).
  - toggling a built-in calls `repo.setBuiltinOverride(id, {enabled:false})`; toggling a custom calls `repo.updateCustomRule(id,{enabled:false})`; **a rejected toggle reverts the switch and shows the error**.
  - built-in editor has no Delete; Save sends only changed fields (e.g. `{cooldownSec: 60}`); "Reset to defaults" calls `repo.resetBuiltinOverride(id)`.
  - Esc and × call `onClose`; the drawer has `role="dialog"` and its heading gets focus.
  - `HubScreen` test: clicking "Rules" opens the drawer and the source tiles remain rendered.
- [ ] **Step 2: Run** `npx vitest run src/ui/hub/rules/RulesDrawer.test.tsx src/ui/hub/HubScreen.test.tsx` → FAIL.
- [ ] **Step 3: Implement.** `HubBody` uses `useRules(hid, watchRules)`; keep `useRuleIndex` for the timeline. `rulesRepo` defaults to `firebaseRulesRepo(hid)`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(p15): rules drawer with built-in toggles and editor`.

### Task 5: Custom rule editor

**Files:**
- Create: `web/src/ui/hub/rules/CustomEditor.tsx`, `web/src/ui/hub/rules/draft.ts`
- Test: `web/src/ui/hub/rules/CustomEditor.test.tsx`, `web/src/ui/hub/rules/draft.test.ts`

**Interfaces:**
- Produces: `newDraft(): CustomRuleInput` = `{ name:"", detect:"", modality:"visual", sources:"all", severity:"info", actions:[], cooldownSec:30, confirmInCloud:false, enabled:true }`; `nameFromDetect(detect: string): string` (trim, first 60 chars, first letter uppercased); `fieldErrors(input: CustomRuleInput): Partial<Record<"name"|"detect"|"sources"|"actions"|"cooldownSec", string>>` built from `validateCustomRule` (error text's leading field name; `actions[...]` → `actions`).
- `CustomEditor({ rule, repo, sources, uploads, testSlot, onDone }: { rule: CustomRule | null; repo: RulesRepo; sources: Source[]; uploads: SoundDoc[]; testSlot?: (draft: CustomRuleInput) => ReactNode; onDone: () => void })`.

- [ ] **Step 1: Write failing tests.**
  - `nameFromDetect("  a cat on the kitchen counter ")` → `"A cat on the kitchen counter"`; 80-char input → 60 chars.
  - typing the sentence fills Name until Name is edited by hand, then stops following.
  - Save disabled with empty sentence; cooldown `-1` shows the cooldown field error.
  - create: Save calls `repo.createCustomRule` with the draft (detect, name, `sources:"all"`, `actions:[{type:"sound",sound:"bark",on:"detecting"}]`, `cooldownSec:30`) and then `onDone`.
  - **switching visual → audio after picking a camera resets sources to `"all"`**.
  - edit: Save calls `repo.updateCustomRule(id, patch)`; "Delete rule" shows the inline confirm, "Keep" hides it, "Delete" calls `repo.deleteCustomRule(id)` then `onDone`.
  - a rejected save shows its message under the buttons and keeps the form.
  - the audio modality shows the cloud explanation text instead of `testSlot`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**; wire into `RulesDrawer` ("+ New rule" and Edit on custom rows).
- [ ] **Step 4: Run** `npx vitest run src/ui/hub/rules` → PASS.
- [ ] **Step 5: Commit** `feat(p15): custom rule editor`.

### Task 6: Test on a camera

**Files:**
- Create: `web/src/ui/hub/rules/useRuleTest.ts`, `web/src/ui/hub/rules/RuleTestPanel.tsx`
- Test: `web/src/ui/hub/rules/useRuleTest.test.tsx`

**Interfaces:**
- Consumes: `buildQuestions`, `buildDevicePrompt`, `parseDeviceReply`, `isDeviceMatch` from `inference/router/devicePrompt`; `onDeviceRunner`, `DEVICE_TIMEOUT_MS`, `type FrameRunner` from `inference/router/deviceModel`; `startVideoSampler` from `triggers/videoSampler`; `HubModelStatus` from `ui/hub/routerPort`.
- Produces:
  - `type RuleTestResult = { status: "idle" } | { status: "running" } | { status: "done"; match: boolean; confidence: number; note: string; latencyMs: number; personPresent: boolean; imageUrl: string } | { status: "error"; message: string }`.
  - `type GrabFrame = (source: LiveSource) => Promise<Blob>`; default `grabFrame` (start → sampler → wait up to 2000 ms for `readyState>=2` → `encodeJpeg` → stop; timeout → `Error("This camera has no picture yet.")`).
  - `useRuleTest({ runner?, grab?, now? }: { runner?: () => FrameRunner; grab?: GrabFrame; now?: () => number }): { result: RuleTestResult; run(source: LiveSource, detect: string): void; reset(): void }`. Default runner factory builds `onDeviceRunner(getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true }))` lazily once per module.
  - `RuleTestPanel({ draft, liveSources, nano, test? }: { draft: CustomRuleInput; liveSources: LiveSource[]; nano: HubModelStatus; test?: ReturnType<typeof useRuleTest> })`.

- [ ] **Step 1: Write failing tests** (fake runner returns JSON text; fake grab returns a Blob; stub `URL.createObjectURL/revokeObjectURL`):
  - match: reply `{"answers":[{"q":1,"match":true,"confidence":0.86,"note":"grey cat on counter"}],"peopleVisible":0}` → `done`, `match:true`, `confidence:0.86`; the runner's prompt contains the draft's `detect`.
  - below threshold (`confidence:0.3`, match true) → `match:false`.
  - unparseable reply → `error` "Nano gave an answer we couldn't read. Try again.".
  - runner rejects → `error` starting "Nano is busy or failed:".
  - grab rejects → `error` "This camera has no picture yet.".
  - **second `run` while running is ignored (runner called once); unmount mid-run → no state update and the object URL is revoked**.
  - panel: with `nano.state !== "available"` the Test button is disabled with "On-device AI isn't ready on this hub" (and "downloading 40%" for `{state:"downloading",progress:40}`); with no live video sources it says "Start a camera to test this rule"; the select lists only `status()==="live"` sources carrying video; result line shows "Match" / "No match", confidence, note, "On-device Gemini Nano · 1.9 s · this frame stayed on this laptop".
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**; pass `testSlot={(d) => <RuleTestPanel draft={d} liveSources={...} nano={...} />}` from `RulesDrawer`. Source list = `hub.sources.map(v=>v.source)`; nano = `snap.model`.
- [ ] **Step 4: Run** `npx vitest run src/ui/hub` → PASS.
- [ ] **Step 5: Commit** `feat(p15): test a rule on a camera with on-device Nano`.

### Task 7: Shell polish (header, mode picker, sign-in)

**Files:**
- Create: `web/src/ui/shell/Mark.tsx` (inline SVG shield + flame, `aria-hidden`), `web/src/ui/shell/icons.tsx` (`HubIcon`, `CameraIcon`, `BellIcon`, `EyeIcon`, `MicIcon` inline SVGs)
- Modify: `web/src/ui/shell/Layout.tsx`, `web/src/ui/shell/ModePicker.tsx`, `web/src/auth/SignIn.tsx` only if its markup needs the shared classes (classes only; no logic change), `web/src/styles.css`
- Test: existing `App.test.tsx`/shell tests; add `Layout shows the sign-out error as a banner below the header`.

- [ ] **Step 1: Write failing test** for the sign-out banner (`role="alert"` element is outside `<header>`).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** header (mark + wordmark, household status pill, spacer, account controls as `.compact`), mode cards with icons, sign-in card.
- [ ] **Step 4: Run** `npx vitest run src/ui/shell src/App.test.tsx src/auth` → PASS.
- [ ] **Step 5: Commit** `feat(p15): branded shell, mode picker and sign-in`.

### Task 8: Hub, node and alerts polish with states

**Files:**
- Modify: `web/src/ui/hub/HubScreen.tsx`, `EventTimeline.tsx`, `hub.css` (shared banners/states), `web/src/ui/node/NodeScreen.tsx`, `node.css`, `web/src/ui/alerts/AlertsScreen.tsx`, `AlertDetail.tsx`, `PushCard.tsx`, `alerts.css`
- Test: existing `HubScreen.test.tsx`, `NodeScreen.test.tsx`, `alerts.test.tsx`; add `alerts feed shows ErrorState with Retry on watch error`, `alerts feed empty state`, `alert detail not-found state`, `node status pill reflects state`.

- [ ] **Step 1: Write the failing tests** above (use existing fakes in each test file).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** per spec §5.5 (loading via `Loading`, errors via `ErrorState`, empties via `Empty`; node status as `.pill` with state class; alerts rows with severity stripe + where badge; full-width ack buttons). Keep all existing text the tests query unless a test is updated alongside.
- [ ] **Step 4: Run** `npx vitest run src/ui` → PASS.
- [ ] **Step 5: Commit** `feat(p15): consistent hub, node and alerts screens`.

### Task 9: Household and join polish, deferred minors

**Files:**
- Modify: `web/src/ui/household/HouseholdScreen.tsx`, `JoinScreen.tsx`, `household.css`
- Test: `HouseholdScreen.test.tsx`, `JoinScreen.test.tsx`

- [ ] **Step 1: Write failing tests:**
  - `revoking the invite whose link is shown clears the link and QR`.
  - `the delay input follows Firestore while not focused` (settings change from 60 → 90 re-renders 90 when not editing) and `blur without a change does not save`.
  - `a watcher error clears after the next successful snapshot`; `a clipboard error clears after a successful action`.
  - empty states: "No invites yet" / members list always has the owner.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** (track the shown link's invite id; `delay` state null unless focused/edited; clear `error` in watcher callbacks and before each `run`).
- [ ] **Step 4: Run** `npx vitest run src/ui/household` → PASS.
- [ ] **Step 5: Commit** `feat(p15): household and join polish; fix stale invite link, delay and errors`.

### Task 10: Whole-app verification and screenshots

- [ ] **Step 1: Run** `cd web && npm test` → all pass; `npm run build` → success; `npm run test:rules` → all pass. Record counts.
- [ ] **Step 2:** Start the emulators + `npm run dev` (per `web/README` / existing scripts), sign in as guest, open `/hub`, add a video-file source, open Rules, create "Cat on the counter", toggle a built-in, open the test panel. With Playwright, screenshot hub (1440×900), node and alerts (412×915) in light and dark into the scratchpad. Verify visually: shared header, tokens, states; no console errors.
- [ ] **Step 3:** If Chrome Nano is available on this laptop, run Test now on the file source and note the result; otherwise record "Nano not available in the test browser; preview covered by unit tests".
- [ ] **Step 4: Commit** any fixes found (`fix(p15): …`).
- [ ] **Step 5:** Owner check list for the Pixel 7a (node and alerts layouts), carried into the item Log by `/pick done P15`.
