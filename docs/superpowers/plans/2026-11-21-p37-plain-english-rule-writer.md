# P37 Plain-English Rule Writer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Describe it" box in the New rule form turns one sentence into a reviewed custom-rule draft via Nano (`PREFER_ON_DEVICE`, JSON).

**Architecture:** P36's `createTextAssistant` gains an optional JSON mode. A prompt + schema module in `web/src/inference/text` asks for a room-named draft; a parser in `web/src/ui/hub/rules` validates, repairs minor issues, maps rooms to source ids and returns a `CustomRuleInput` or a clear error. `CustomEditor` (new rules only) shows the box and fills its own state from the result.

**Tech Stack:** TypeScript, React, Vite, Vitest + Testing Library, `firebase/ai` (Firebase AI Logic).

**Spec:** `docs/superpowers/specs/2026-11-21-p37-plain-english-rule-writer-design.md`

## Global Constraints

- Text only through `PREFER_ON_DEVICE`; no frames (spec §5.3, §10.3).
- English UI copy.
- Actions allowed in drafts: `push`, `sound` (built-in names `bark | clap | siren | chime`, `on: detecting | hub | all`), `siren`, `escalate`. No `speak` (P35 not merged).
- Draft defaults: `confirmInCloud: false`, `enabled: true`, `name = nameFromDetect(detect)`.
- Cooldown range 0–86400 (`MAX_COOLDOWN_SEC`); `detect` ≤ 300 (`MAX_DETECT`); sentence sent to the model capped at 300 chars.
- Hard-failure copy: `Couldn't turn that into a rule: <reason>. Try rephrasing, or fill in the form yourself.`
- No new dependencies. Worktree setup: `web/node_modules` is a symlink to the root checkout's `web/node_modules` (gitignored).

## Review Focus

1. The model answers with JSON wrapped in ```` ```json ```` fences (cloud sometimes does) → parse it anyway (strip fences). Test in Task 2.
2. The household has no sources at all, or none of the needed modality → draft uses `"all"`, note says so, no crash. Test in Task 2.
3. Two rooms whose names differ only in case/spacing ("living room" vs "Living Room") → both match via `roomKey`. Test in Task 2.
4. The model call throws (offline, App Check, quota) → the form shows the hard-failure message with the error text, form untouched, button usable again. Test in Task 3.
5. The user presses Write it for me twice, or with an empty box → button disabled while busy and when the box is blank. Test in Task 3.

---

### Task 0: Worktree setup

- [ ] **Step 1:** `ln -s /home/imry/Desktop/Imry/hackathons/BuildHybridAI-2026/web/node_modules web/node_modules` (from the worktree root).
- [ ] **Step 2:** `npm --prefix web test -- src/inference/text src/ui/hub/rules` → all pass (baseline).

### Task 1: JSON mode for the text assistant

**Files:**
- Modify: `web/src/inference/text/assistant.ts`
- Test: `web/src/inference/text/assistant.test.ts`

**Interfaces:**
- Produces: `TextAssistant = { ask(prompt: string, opts?: AskOptions): Promise<TextAnswer> }`, `export type AskOptions = { json?: { device: object; cloud: ObjectSchema } }` (`ObjectSchema` from `firebase/ai`). Exported from `index.ts`.

- [ ] **Step 1: Failing test** `"JSON mode sets the on-device response constraint and the cloud schema"`: call `a.ask("p", { json: { device: { type: "object" }, cloud: Schema.object({ properties: { x: Schema.string() } }) } })`; assert `params.onDeviceParams.promptOptions.responseConstraint` equals `{ type: "object" }`, `params.inCloudParams.generationConfig.responseMimeType === "application/json"`, `responseSchema` is the passed schema, and `temperature === 0.2`. Second assertion in the existing PREFER_ON_DEVICE test: without opts, `onDeviceParams.promptOptions` is undefined and `generationConfig.responseMimeType` is undefined.
- [ ] **Step 2:** `npm --prefix web test -- src/inference/text/assistant.test.ts` → FAIL.
- [ ] **Step 3:** Implement: spread `promptOptions: { responseConstraint: opts.json.device }` into `onDeviceParams` and `responseMimeType`/`responseSchema` into `generationConfig` only when `opts?.json`.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(P37): JSON mode for the text assistant`.

### Task 2: Rule-writer prompt, schema and draft parser

**Files:**
- Create: `web/src/inference/text/rulePrompt.ts`, test `rulePrompt.test.ts`
- Create: `web/src/ui/hub/rules/writeRule.ts`, test `writeRule.test.ts`
- Modify: `web/src/inference/text/index.ts` (export)

**Interfaces:**
- Consumes: `TextAssistant`, `AskOptions` (Task 1); `CustomRuleInput`, `Source`, `roomKey`, `BUILTIN_SOUNDS`, `SOUND_TARGETS`, `SEVERITIES`, `MAX_DETECT`, `MAX_COOLDOWN_SEC`, `MAX_ACTIONS`, `validateCustomRule` (`rules/model`); `nameFromDetect` (`./draft`).
- Produces:
  - `rulePrompt.ts`: `MAX_SENTENCE_CHARS = 300`; `ruleWriterPrompt(sentence: string, rooms: string[]): string`; `RULE_DRAFT_JSON_SCHEMA` (JSON Schema object for Nano); `ruleDraftCloudSchema(): ObjectSchema`. Reply shape: `{ detect: string; modality: "visual"|"audio"; rooms: string[]; severity: "info"|"warning"|"critical"; actions: { type: "push"|"sound"|"siren"|"escalate"; sound?: string; on?: "detecting"|"hub"|"all" }[]; cooldownSec: integer }`.
  - `writeRule.ts`: `type WriteResult = { ok: true; draft: CustomRuleInput; notes: string[]; source: AnswerSource } | { ok: false; message: string }`; `parseRuleDraft(text: string, sources: Source[]): { ok: true; draft: CustomRuleInput; notes: string[] } | { ok: false; reason: string }`; `failMessage(reason: string): string`; `writeRule(assistant: TextAssistant, sentence: string, sources: Source[]): Promise<WriteResult>` (builds the prompt from the distinct `room` values of `sources`, asks in JSON mode, parses; a thrown error becomes `{ ok: false, message: failMessage(<error message>) }`).

Prompt content (wording left to the builder): role line ("You turn one sentence into a Hearthguard home-monitor rule"); the sentence inside `<sentence>` (trimmed, capped); the room list; `visual` for things a camera sees, `audio` for things a mic hears; `detect` restates what to watch for as a short noun phrase ("A dog on the sofa"); default action `push` when the sentence says "tell me / let me know / alert me"; `sound` only when it names one of the built-in sounds; severity `info` unless danger is implied; cooldown 30 unless stated. JSON only.

Parser rules (`parseRuleDraft`):
- Strip a surrounding ```` ``` ````/```` ```json ```` fence, then `JSON.parse`; failure → reason `"the reply wasn't valid JSON"`. Non-object → `"the reply wasn't a rule"`.
- `detect` missing/blank → `"it didn't say what to watch for"`; longer than `MAX_DETECT` → sliced.
- `modality` not `visual|audio` → `"it didn't say whether to look or listen"`.
- `severity` unknown → `info`, note `Severity set to Info.`
- Actions: non-array → `[]`. Keep `push|siren|escalate` (once each); `sound` kept only with a built-in name, `on` defaulting to `detecting` when invalid; anything else dropped with note `Left out an action Hearthguard doesn't have.` (once). Cap at `MAX_ACTIONS`.
- `cooldownSec`: non-finite → 30; else `Math.round`, clamped to `[0, MAX_COOLDOWN_SEC]`; note `Cooldown adjusted to N s.` when clamped.
- Rooms → sources: kind `"video"` for visual, `"audio"` for audio; for each returned room, ids of sources with that modality whose `roomKey(room)` matches. Unmatched room → note `No camera in "Garage", so it watches all cameras.` (`mic`/`listens to all mics` for audio). No ids → `"all"`.
- Result passes `validateCustomRule`; otherwise `{ ok: false, reason: errs[0] }`.
- `failMessage(r)` = `Couldn't turn that into a rule: ${r}. Try rephrasing, or fill in the form yourself.`

- [ ] **Step 1: Failing tests** in `rulePrompt.test.ts`: prompt contains the sentence in `<sentence>`, every room name, and caps a 400-char sentence to 300; `RULE_DRAFT_JSON_SCHEMA.required` includes `detect` and `modality`.
- [ ] **Step 2: Failing tests** in `writeRule.test.ts` with sources `living = { id:"cam1", room:"Living room", modalities:["video"] }`, `kitchenMic = { id:"mic1", room:"Kitchen", modalities:["audio"] }`, `hall = { id:"cam2", room:"Hallway", modalities:["video"] }`:
  - dog-on-sofa reply `{detect:"A dog on the sofa",modality:"visual",rooms:["living room"],severity:"info",actions:[{type:"push"}],cooldownSec:30}` → draft `{ name:"A dog on the sofa", modality:"visual", sources:["cam1"], actions:[{type:"push"}], confirmInCloud:false, enabled:true }`, notes `[]`.
  - dog-barks reply `{..., modality:"audio", rooms:["Kitchen"] }` → `modality:"audio"`, `sources:["mic1"]`.
  - fenced reply ```` ```json {…}``` ```` parses.
  - `"not json"` → `{ ok:false, reason:"the reply wasn't valid JSON" }`; `failMessage` gives the exact copy above.
  - missing detect → `"it didn't say what to watch for"`; `modality:"smell"` → `"it didn't say whether to look or listen"`.
  - room `"Garage"` → `sources:"all"`, note `No camera in "Garage", so it watches all cameras.`; empty sources list → `"all"`.
  - actions `[{type:"call"},{type:"push"},{type:"push"},{type:"sound",sound:"bark",on:"moon"}]` → `[{type:"push"},{type:"sound",sound:"bark",on:"detecting"}]`, note about the dropped action.
  - `cooldownSec: 999999` → 86400 with note; `severity:"urgent"` → `info` with note.
  - `writeRule` with a fake assistant whose `ask` rejects `new Error("offline")` → `{ ok:false, message: failMessage("offline") }`; with a fake that resolves, the `ask` call received `opts.json` and the result carries `source`.
- [ ] **Step 3:** Run `npm --prefix web test -- src/inference/text src/ui/hub/rules/writeRule.test.ts` → FAIL.
- [ ] **Step 4:** Implement both files per the interfaces and rules above.
- [ ] **Step 5:** Same command → PASS.
- [ ] **Step 6:** Commit `feat(P37): rule-writer prompt and draft parser`.

### Task 3: "Describe it" box in the New rule form

**Files:**
- Modify: `web/src/ui/hub/rules/CustomEditor.tsx`, `web/src/ui/hub/rules/RulesDrawer.tsx`, `web/src/ui/hub/rules/rules.css`
- Test: `web/src/ui/hub/rules/CustomEditor.test.tsx`

**Interfaces:**
- Consumes: `WriteResult`, `writeRule` (Task 2); `defaultTextAssistant` (P36).
- Produces: `CustomEditor` prop `writer?: (sentence: string) => Promise<WriteResult>`. `RulesDrawer` passes `writer={(s) => writeRule(defaultTextAssistant(), s, sources)}`.

UI: shown only when `rule === null && writer`. Above the existing first field: label `Describe it in your own words`, textarea `id="rule-describe"` (maxLength 300, placeholder `Tell me if the dog gets on the sofa`), button `Write it for me` (disabled when blank or busy; label `Writing…` while busy). On ok: replace `d` with the draft, set the cooldown string, keep `nameTouched` false, show a `role="status"` line `Drafted on this laptop. Check it, then save.` / `Drafted in the cloud. Check it, then save.` / `Drafted. Check it, then save.` (unknown) plus each note. On failure: `role="alert"` with the message; form unchanged.

- [ ] **Step 1: Failing tests** (fake writer via `vi.fn`; sources include a Living-room camera `cam1` and Kitchen mic):
  - `"Write it for me fills the form from a visual draft"`: type "tell me if the dog gets on the sofa", click; expect sentence field `A dog on the sofa`, Look radio checked, `Living room` camera chip checked, Push checked, status text `Drafted on this laptop`; click Save rule → `repo.createCustomRule` called with `modality:"visual"`, `sources:["cam1"]`, `actions:[{type:"push"}]`.
  - `"an audio draft selects Listen"`.
  - `"a failed draft shows the message and leaves the form alone"`: writer resolves `{ok:false,message:"Couldn't turn that into a rule: the reply wasn't valid JSON. Try rephrasing, or fill in the form yourself."}` → alert shown, sentence field still empty; writer rejecting also shows an alert and re-enables the button.
  - `"button is disabled when blank and while writing"`.
  - `"no Describe box when editing an existing rule or without a writer"`.
- [ ] **Step 2:** `npm --prefix web test -- src/ui/hub/rules/CustomEditor.test.tsx` → FAIL.
- [ ] **Step 3:** Implement in `CustomEditor.tsx`; wire `RulesDrawer.tsx`; small CSS for the box (`.rule-describe`, using existing tokens).
- [ ] **Step 4:** Same command → PASS; then `npm --prefix web test` and `npx --prefix web tsc --noEmit -p web` → all pass, no type errors.
- [ ] **Step 5:** Commit `feat(P37): Describe it box writes a rule draft`.

### Task 4: Live check and docs

- [ ] **Step 1:** Run the hub against the emulators (`docs/firebase.md` / P36 knowledge-log entry for the command) in Chrome with Nano; with a camera in room "Living room", type "tell me if the dog gets on the sofa" → visual, Living-room camera, push; Save → rule appears in Your rules. Type "if the dog barks" → Listen. Repeat once with `?nano=off` (cloud label). Record results.
- [ ] **Step 2:** Add a "Rule writer" paragraph to `web/src/inference/text` docs if a README exists there, otherwise to `web/src/inference/router/README.md`'s text-assistant section; commit `docs(P37): rule writer`.

### Finishing

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P37` first.
- You are already in this item's isolated worktree. Do not create another worktree.
- Ask choices and approvals with `AskUserQuestion`.
