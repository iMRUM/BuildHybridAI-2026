# P91 Camera card: ready badge and rule chips — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every hub camera card shows a status badge (Ready / Checking… / alert type / Not watching) plus one short "rule" chip per applied rule, with matched chips highlighted and the rest grayed; the card is redesigned per an Impeccable critique.

**Architecture:** Rules gain an optional stored `label` (built-ins in code). A pure `cardBadges()` in `web/src/ui/hub/badges.ts` derives badge and chip states from the same router decisions/events `tileVerdict` uses plus hub state; a `RuleBadges` component renders them inside `SourceTile`. `tileVerdict` is untouched.

**Tech Stack:** TypeScript, React, Vite, Vitest + Testing Library, Firestore security rules (emulator tests), Impeccable design skill.

**Spec:** `docs/superpowers/specs/2026-11-29-p91-camera-card-ready-badge-and-rule-chips-design.md`

## Global Constraints

- English UI copy, exactly: "Ready", "Checking…", "Not watching", reasons "Offline" | "Connecting" | "Checks stopped" | "Checks paused" | "Cloud paused" | "Cloud limit" | "No rules"; chip caption "rule"; editor hint "Shown on camera cards"; overflow "+N more".
- `MAX_LABEL = 24`; label optional, trimmed, 1-24 chars when present; fallback `name` cut to 24 with "…".
- No change to router, cooldowns, caps, `tileVerdict` or decisions table.
- Colour is never the only signal; new colour pairs go in `docs/design/contrast-pairs.json`; pulse stops under `prefers-reduced-motion`.
- Firestore rules deploy only from master, not concurrently with P95's deploy.
- You are already in this item's worktree: do not create another. Ask choices/approvals with `AskUserQuestion`. At finishing, run `/pick done P91` first.
- Tests: `cd web && npm test` and `cd web && npx tsc --noEmit`; rules: `cd web && npm run test:rules`.

## Review Focus

1. A rule whose `sources` lists a camera id that was removed, or an audio rule on a video-only camera — chips must not show it (`rulesForSource` test: modality filter).
2. A decision whose `decidedRuleIds` names a rule since deleted or disabled — badge must still show an alert label (fallback `e.ruleName`/"Rule matched") and never crash (badges test).
3. A camera with many rules (8 built-ins + customs) on a narrow card — matched chip must stay visible when collapsed (RuleBadges test).
4. An old custom rule doc without `label` and an old client writing without it — must stay valid (rules emulator test + repo omits empty label).
5. Critical alarm state — badge row must not add a second live announcement nor push answers out (RuleBadges test: no `role="status"` when critical; layout check in Chrome).

---

### Task 1: Stored short label (model, built-ins, Firestore rules, repo)

**Files:**
- Modify: `web/src/rules/model.ts` (RuleBase, `MAX_LABEL`, `validateCustomRule`, new `ruleLabel`)
- Modify: `web/src/rules/builtins.ts` (a `label` on each built-in)
- Modify: `web/src/rules/rulesRepo.ts` (`CUSTOM_FIELDS` + omit empty label on write)
- Modify: `firestore.rules` (`isValidCustomRule`)
- Test: `web/src/rules/model.test.ts`, `web/src/rules/builtins.test.ts`, `web/test/firestore.rules.test.ts`

**Interfaces:**
- Produces: `RuleBase.label?: string`; `export const MAX_LABEL = 24`; `export function ruleLabel(rule: Pick<RuleBase, "name" | "label">): string`.

- [ ] **Step 1: Failing tests.** model.test.ts: `validateCustomRule({...valid, label: "Cat on counter"})` → `[]`; `label: "x".repeat(25)` → one error starting `"label"`; `label: "  "` → error; no label → `[]`. `ruleLabel({name:"Cat on the kitchen counter"})` → `"Cat on the kitchen coun…"` (23 chars + "…" = 24); `ruleLabel({name:"Baby crying"})` → `"Baby crying"`; `ruleLabel({name:"X", label:"Cat on counter"})` → `"Cat on counter"`. builtins.test.ts: every built-in has a label ≤ 24 and the table maps ids → `Unattended fire`, `Fire, people present`, `Person fallen`, `Stove left on`, `Smoke alarm`, `Baby crying`, `Glass breaking`, `Call for help` (built-in ids from `builtins.ts`).
- [ ] **Step 2: Run** `cd web && npx vitest run src/rules` → FAIL.
- [ ] **Step 3: Implement.** `label` validated via existing `textErrors(input.label, "label", MAX_LABEL)` only when `input.label !== undefined`. Built-in override merge leaves `label` alone (overrides can't carry it).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Firestore.** In `isValidCustomRule`, keep `hasAll(fields)`; `hasOnly(fields.concat(["label"]))`; `&& (!("label" in d) || isLabel(d.label, 24))`. Add tests in firestore.rules.test.ts: create with `label: "Cat on counter"` succeeds; with 25-char label fails; without label succeeds (existing test). `rulesRepo`: add `"label"` to `CUSTOM_FIELDS`; on create/update drop `label` when it's `undefined` or blank.
- [ ] **Step 6: Run** `cd web && npm run test:rules` (emulator) → PASS; `npm test` → PASS.
- [ ] **Step 7: Commit** `feat(P91): optional short label on rules`.

### Task 2: Rule writer and editor fill the label

**Files:**
- Modify: `web/src/inference/text/rulePrompt.ts` (prompt line + both schemas: `label` string, not required)
- Modify: `web/src/ui/hub/rules/writeRule.ts` (`parseRuleDraft` sets `label`)
- Modify: `web/src/ui/hub/rules/draft.ts` (`labelFrom(text: string): string`)
- Modify: `web/src/ui/hub/rules/CustomEditor.tsx` ("Short label" field; add `"label"` to `KEYS`)
- Test: `web/src/inference/text/rulePrompt.test.ts`, `web/src/ui/hub/rules/writeRule.test.ts`, `web/src/ui/hub/rules/CustomEditor.test.tsx`

**Interfaces:**
- Consumes: `MAX_LABEL`, `RuleBase.label` (Task 1).
- Produces: `labelFrom(text: string): string` — trimmed, collapsed spaces, first letter upper case, cut to 24 with "…" when longer.

- [ ] **Step 1: Failing tests.** rulePrompt: prompt contains `"- label: 2 or 3 words naming what is watched for, e.g. \"Cat on counter\" or \"Smoke alarm\""`; `RULE_DRAFT_JSON_SCHEMA.properties.label` is `{type:"string"}` and not in `required`. writeRule: reply with `"label":"cat on counter"` → `draft.label === "Cat on counter"`; 40-char label → 24 chars ending "…"; missing/blank label → `labelFrom(detect)`. CustomEditor: after a draft, a textbox named "Short label" shows the drafted label; typing a new name doesn't overwrite a hand-edited label; typing in "Short label" then generating again keeps it (touched set); hint "Shown on camera cards"; maxLength 24.
- [ ] **Step 2: Run** `cd web && npx vitest run src/inference/text src/ui/hub/rules` → FAIL.
- [ ] **Step 3: Implement.** Cloud schema: add `label: Schema.string()` and list it in `optionalProperties`. Editor: label follows drafts until touched (reuse the `touched` ref with key `"label"`); empty field saves no label.
- [ ] **Step 4: Run** → PASS, then `npm test`.
- [ ] **Step 5: Commit** `feat(P91): rule writer and editor set the short label`.

### Task 3: Demo rules carry labels

**Files:**
- Modify: `web/src/demo/catalog.ts` (`rule()` helper takes a label; `DEMO_RULE_GROUPS`)
- Modify: `web/src/demo/seed.ts` (update branch writes `label` with `sources`)
- Test: `web/src/demo/catalog.test.ts`, `web/test/demo.emulator.test.ts`

- [ ] **Step 1: Failing tests.** catalog: labels `cat` "Cat on counter", `lab` "Lab boil-over", `classroom` "Person collapsed", `hillside` "Hillside smoke", `creek` "Creek flooding", `waves` "Dangerous waves", `chainsaw` "Chainsaw". demo emulator: re-seeding a household whose cat rule exists without a label gives it `label: "Cat on counter"`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (line 75's update becomes `{ sources, label: spec.input.label }`, likewise the P84 creek branch already spreads input). **Step 4: Run** `npm test` + `npm run test:rules` → PASS.
- [ ] **Step 5: Commit** `feat(P91): demo rules carry short labels`.

### Task 4: Impeccable critique of the current card

**Files:**
- Create: `docs/design/p91-camera-card-critique.md`

- [ ] **Step 1:** Invoke `impeccable:impeccable` (critique) on the hub card as it is on the hosted app (`https://hearthguard-2026.web.app`, "Try the demo") in Chrome Browser 1: idle, demo selection, alarm, phone-waiting states; read `PRODUCT.md`, `docs/design/brief.md`.
- [ ] **Step 2:** Write the critique file: findings ranked (severity, what, why, fix), plus a "Badge row direction" section (pill shape, caption, placement under title row, colour tokens). Each later fix references its finding number.
- [ ] **Step 3: Commit** `docs(P91): Impeccable critique of the camera card`.

### Task 5: The badge model

**Files:**
- Create: `web/src/ui/hub/badges.ts`
- Test: `web/src/ui/hub/badges.test.ts`

**Interfaces:**
- Consumes: `ruleLabel` (Task 1); `isOpenAlert`, the `tileVerdict` selection helpers from `verdict.ts` (export `onlyHeld`, `leftOutCooling`, `stoppedCheck`, `forSource` if needed — move only, no behaviour change); `VERDICT_OUTCOMES`; `cloudStop` type `CloudStop` from `inference/router/cap`.
- Produces:
  ```ts
  export type OffReason = "Offline" | "Connecting" | "Checks stopped" | "Checks paused" | "Cloud paused" | "Cloud limit" | "No rules";
  export type BadgeState = { kind: "ready" } | { kind: "checking" } | { kind: "alert"; severity: Severity; label: string } | { kind: "off"; reason: OffReason };
  export type ChipState = "idle" | "checking" | "matched" | "grayed";
  export type Chip = { ruleId: string; label: string; name: string; severity: Severity; state: ChipState };
  export type CardBadges = { badge: BadgeState; chips: Chip[] };
  export type HubBadgeState = { videoPaused: boolean; connected: boolean; cloudStop: CloudStop | null };
  export function rulesForSource(source: Source, rules: Rule[]): Rule[];
  export function cardBadges(a: { view: Pick<HubSourceView, "source" | "status" | "error">; rules: Rule[]; decisions: HubDecision[] | null; events: EventDoc[]; hub: HubBadgeState }): CardBadges;
  ```

- [ ] **Step 1: Failing tests** (table-driven; fixtures: a video camera `cam` and audio-only `mic`, rules fire (critical builtin), cat (info custom, label "Cat on counter"), baby (audio)):
  - `rulesForSource`: disabled excluded; `sources:["other"]` excluded; audio rule excluded on `cam`, visual on `mic`; order critical→info, built-in before custom, then label.
  - ready: live, rules, newest decision no-match → `{kind:"ready"}`, chips all idle.
  - checking: pending warning event for cat → `checking`, cat chip `checking`, others `idle` (not alert).
  - matched: decision `match` `decidedRuleIds:["cat"]` → `{kind:"alert",severity:"info",label:"Cat on counter"}`; cat `matched`, fire `grayed`. Two decided (fire+cat) → both matched, severity critical, label of fire.
  - asked-not-decided: `ruleIds:["fire","cat"]`, `decidedRuleIds:["cat"]` → fire `grayed`.
  - open critical event overrides newer no-match decision → alert critical.
  - alert persists until a newer verdict decision: match then older-than-newest no-match → ready; match newest with later snapshot decision → still alert.
  - off: status `ended` → Offline; `starting` → Connecting; `view.error` → Checks stopped; `connected:false` → Checks stopped; no rules → No rules; `cam` with `videoPaused` → Checks paused; `mic` with `cloudStop:"paused"` → Cloud paused; `mic` with `cloudStop:"limit"` → Cloud limit; `cam` with `cloudStop:"paused"` and not videoPaused → ready.
  - deleted rule in `decidedRuleIds` → alert label "Rule matched", severity warning, no throw.
- [ ] **Step 2: Run** `cd web && npx vitest run src/ui/hub/badges.test.ts` → FAIL.
- [ ] **Step 3: Implement** following the spec's precedence 1-7 exactly; the verdict decision is selected with the same loop as `tileVerdict` (skip snapshot, failed/error, `leftOutCooling`, `onlyHeld`; first `VERDICT_OUTCOMES` or `stoppedCheck` wins; else first held).
- [ ] **Step 4: Run** → PASS; `npm test` (verdict tests still pass).
- [ ] **Step 5: Commit** `feat(P91): card badge model`.

### Task 6: RuleBadges component, card redesign and wiring

**Files:**
- Create: `web/src/ui/hub/RuleBadges.tsx`, `web/src/ui/hub/RuleBadges.test.tsx`
- Modify: `web/src/ui/hub/SourceTile.tsx` (new optional prop `badges?: CardBadges`; render row below title/answers), `web/src/ui/hub/HubScreen.tsx` (compute per tile), `web/src/ui/hub/hub.css`, `docs/design/contrast-pairs.json`
- Test: `web/src/ui/hub/SourceTile.test.tsx`

**Interfaces:**
- Consumes: `CardBadges`, `cardBadges`, `HubBadgeState` (Task 5); critique file (Task 4).
- Produces: `export function RuleBadges(p: { badges: CardBadges; critical: boolean; maxVisible?: number }): JSX.Element`.

- [ ] **Step 1: Failing tests.** RuleBadges: ready → text "Ready" in a `role="status"`; each chip `listitem` named `"Rule: Cat on counter, matched"` / `"…, grayed"` / `"…, checking"` / idle `"Rule: Cat on counter"`, and shows caption "rule"; `title` is the full name; off → "Not watching" and "Offline"; critical → no `role="status"`; `maxVisible: 2` with 5 chips where the 4th is matched → matched chip visible plus "+2 more" button; clicking it shows all. SourceTile: with `badges` the list "Rules on this camera" renders; on critical it renders after the "Seen it" button.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Collapse past two rows via `ResizeObserver` measuring row offsets (when `maxVisible` absent); matched/checking chips never hidden. HubScreen: `hub = { videoPaused: paused, connected: snap.connected, cloudStop: cloudStop(caps, now) }` using the same caps the banner reads (`new CloudCaps(browserKV())` once via `useState`). CSS: badge and chip styles from existing severity/muted tokens, the pulse under `@media (prefers-reduced-motion: no-preference)` only; apply the critique's material fixes (each referenced by finding number in the commit message). Add the new foreground/background pairs to `contrast-pairs.json` and run its checker if the repo has one (`grep -rn contrast-pairs web scripts`).
- [ ] **Step 4: Run** `npm test` and `npx tsc --noEmit` → PASS.
- [ ] **Step 5:** Run the dev app (`cd web && npm run dev` against emulators or the hosted project as the repo's README says) and look at the card in Chrome: ready, demo cat match, critical fire, offline phone. Fix layout issues.
- [ ] **Step 6: Commit** `feat(P91): ready badge and rule chips on camera cards`.

### Task 7: Impeccable polish pass and record

**Files:**
- Modify: `docs/design/p91-camera-card-critique.md`, any of `hub.css` / `RuleBadges.tsx` / `SourceTile.tsx`

- [ ] **Step 1:** Invoke `impeccable:impeccable` (polish/audit) on the new card; apply material fixes.
- [ ] **Step 2:** Append "After" section to the critique file: each finding → applied / not applied with reason; screenshots paths if saved.
- [ ] **Step 3:** `npm test`, `npx tsc --noEmit` → PASS. **Commit** `polish(P91): Impeccable pass on the camera card`.

### After the tasks (in `/pick done P91`)

Whole-branch review; land on master; deploy `firestore:rules` and hosting from master (not concurrently with P95); check in Chrome on the hosted app: signed-in card Ready + chips, demo cat flip, fire critical with answers intact, a not-watching card. Screenshots go in the item log.
