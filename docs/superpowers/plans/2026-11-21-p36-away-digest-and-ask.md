# P36 Away digest and Ask-your-home Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "While you were away" digest and an Ask box on the hub, answered over event text with `PREFER_ON_DEVICE`, labelled on-device or cloud, and counted in the hybrid strip.

**Architecture:** Pure functions in `web/src/inference/text` compact the event log under a token budget with exact tallies and build prompts; a thin runner wraps a `PREFER_ON_DEVICE` model and maps `inferenceSource` to a label; a module-level tally counts answers. `web/src/ui/hub/digest` holds the last-seen window, a one-shot events query hook, and the card UI wired into `HubScreen`.

**Tech Stack:** TypeScript, React, Vite, Vitest + Testing Library, firebase 13.4 (`firebase/ai` 3.1, `firebase/firestore`).

**Spec:** `docs/superpowers/specs/2026-11-21-p36-away-digest-and-ask-design.md`

## Global Constraints

- Text only: event records, never frames, snapshots or clips in any prompt.
- Mode `InferenceMode.PREFER_ON_DEVICE`; `?nano=off` uses `ONLY_IN_CLOUD`. Cloud model from Remote Config (`loadCloudConfig(app).modelName`, default `gemini-3.5-flash-lite`).
- Label comes from `response.inferenceSource`: `"on_device"` → device, `"in_cloud"` → cloud; absent → cloud when mode is `ONLY_IN_CLOUD`, else `"unknown"` (shown as "Unknown source", never guessed as device).
- Digest window: since hub last seen (localStorage key `hearthguard.hubLastSeen.<hid>`), capped at 24 h; none stored → last 24 h. Ask window: always the last 24 h (`now − DAY_MS`); the spec's "since last seen if longer, capped at 24 h" reduces to that.
- Log budget `LOG_TOKEN_BUDGET = 6000` tokens, estimate `Math.ceil(chars / 4)`.
- One-shot events query limit `DIGEST_EVENT_LIMIT = 500`.
- UI copy in English. Note line exactly: "Uses event text only, never camera frames. Without on-device AI, the text is sent to Gemini in the cloud."
- Hub only (not the alerts view). No multi-turn.
- Run tests from `web/`: `npm test`. Typecheck: `npx tsc --noEmit`.

## Review Focus

1. Events with `createdAt: null` (local pending writes) in the window → treated as "now", never crash, never dropped. (Task 1 test `pending createdAt counts as now`.)
2. A huge window (500 events) → output stays under budget, tallies still cover all 500, omitted-count line present. (Task 1 `trims oldest non-critical first`.)
3. Ask with an empty or whitespace question → button disabled, no model call. (Task 5 `empty question does not call`.)
4. Model call throws (Nano download failure, offline, App Check) → card shows error + Retry, tally unchanged. (Task 5 `shows error and retry`.)
5. Clock/last-seen in the future or garbage in localStorage → falls back to now−24 h. (Task 4 `garbage last-seen falls back`.)

---

### Task 0: Worktree dependencies

- [ ] **Step 1:** In `web/`, run `npm ci` (the worktree has no `node_modules`). Expected: installs without error.
- [ ] **Step 2:** `npm test` → existing suite passes (baseline; record the counts).

### Task 1: Log compaction, tallies, trimming (`compact.ts`)

**Files:**
- Create: `web/src/inference/text/compact.ts`, `web/src/inference/text/compact.test.ts`, `web/src/inference/text/fixtures.ts`

**Interfaces:**
- Consumes: `EventDoc` from `web/src/rules/model.ts`.
- Produces:
  - `export const LOG_TOKEN_BUDGET = 6000;`
  - `export function estimateTokens(s: string): number` (`Math.ceil(s.length / 4)`)
  - `export type CompactLog = { text: string; total: number; shown: number; omitted: number; tokens: number }`
  - `export function compactLog(events: EventDoc[], opts: { now: number; timeZone?: string; budget?: number }): CompactLog`
  - `export function eventStatusWords(e: EventDoc): string`
  - `fixtures.ts`: `export function demoEvents(now: number): EventDoc[]` — the demo-shaped log, times relative to `now`: Kitchen unattended fire critical, cloud confirmed, `escalatedAt` set, not acknowledged (−3 h); Kitchen fire dismissed by cloud (false alarm avoided, −5 h); Kitchen "Cat on counter" custom warning ×3 confirmed with bark, ack seen (−6 h, −6h20, −6h40); Hallway "Person fallen" critical confirmed, ack seen (−2 h); Nursery "Baby crying" audio warning confirmed (−1 h). Living room has no events. Exactly 7 events, 1 dismissed.

Algorithm (not determined by tests alone):
- Status words: `status==="dismissed"` → "dismissed by cloud check (false alarm avoided)"; `ack?.kind==="false_alarm"` → "marked false alarm"; else "confirmed in cloud" when `cloud?.match` else "confirmed on device"/"pending"; then append "escalated to backup contacts" if `escalatedAt`, "acknowledged" if `ack?.kind==="seen"`, else "not acknowledged" for non-dismissed.
- Merge consecutive-by-rule groups: events with same `ruleId`, `room`, and identical status words merge into one line `Cat on counter ×3 · Kitchen · 10:20–11:00 · <status>`. Single events: `14:02 · Kitchen · Unattended fire (critical) · <status> · "<alertText>"` (alertText only when non-null, truncated to 120 chars).
- Header (always whole window): `Window: <total> events.` then `By room: Kitchen 5, Hallway 1, Nursery 1.` `By rule: …` `Confirmed: N. False alarms avoided (dismissed by cloud): N. Not acknowledged: N. Escalated: N.` Sort rooms/rules by count desc then name.
- Lines newest first. If `estimateTokens(header + lines) > budget`: drop lines oldest-first among non-critical; then oldest critical; stop when it fits; append `<omitted> earlier events not shown.` (counts events, not lines).
- Times formatted `HH:MM` 24 h with weekday when not today, in `timeZone` (default local) via `Intl.DateTimeFormat`. `createdAt === null` → `now`.

- [ ] **Step 1: Write failing tests** in `compact.test.ts`:
  - `tallies the demo log`: `compactLog(demoEvents(NOW), {now: NOW, timeZone: "UTC"})` → `total === 7`; text contains `"By room: Kitchen 5, Hallway 1, Nursery 1."` and `"False alarms avoided (dismissed by cloud): 1."` and `"Escalated: 1."`.
  - `merges repeats`: text contains `"Cat on counter ×3 · Kitchen"`; `shown === 7`, `omitted === 0`.
  - `status words`: dismissed event → contains "false alarm avoided"; escalated fire → contains "escalated to backup contacts" and "not acknowledged".
  - `pending createdAt counts as now`: an event with `createdAt: null` appears in the line list with the `now` time.
  - `trims oldest non-critical first`: 500 generated events (each distinct room or alertText so they don't merge) with `budget: 600` → `estimateTokens(text) <= 600`, `total === 500`, `omitted > 0`, text includes `` `${omitted} earlier events not shown.` ``, and a critical event older than kept warnings is still present.
  - `empty`: `compactLog([], …)` → `total === 0`, text contains "Window: 0 events."
- [ ] **Step 2:** `npx vitest run src/inference/text/compact.test.ts` → FAIL (module not found).
- [ ] **Step 3:** Implement `compact.ts` and `fixtures.ts`.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(P36): compact event log with tallies under a token budget`.

### Task 2: Prompts (`prompts.ts`)

**Files:** Create `web/src/inference/text/prompts.ts`, `prompts.test.ts`.

**Interfaces:**
- Consumes: `CompactLog`.
- Produces:
  - `export function digestPrompt(log: CompactLog, window: { from: number; now: number; timeZone?: string }): string`
  - `export function askPrompt(log: CompactLog, question: string, now: number, timeZone?: string): string`
  - `export const MAX_QUESTION_CHARS = 300;`

Both prompts: role line ("You are Hearthguard, a home-safety monitor. You only know the event log below."), the current local time, the window, then the log text between `<log>`/`</log>`. Digest asks for 2–4 plain sentences, most serious first, use the counts given, mention false alarms avoided if any, no markdown. Ask: answer in 1–3 sentences only from the log; if the log does not say, reply exactly starting "I don't know" and say what the log covers; question trimmed and cut to `MAX_QUESTION_CHARS`, placed between `<question>` tags.

- [ ] **Step 1: Failing tests:** `digestPrompt` contains the log text and "2–4" ... (assert contains `log.text`, `"<log>"`, `"most serious first"`); `askPrompt` contains the question trimmed, cuts a 1000-char question to 300 chars, contains `"I don't know"`; neither contains "image" or "frame" instructions (assert `/image|frame|photo/i` not matched).
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** run → PASS.
- [ ] **Step 5:** Commit `feat(P36): digest and ask prompts`.

### Task 3: Hybrid text runner and tally (`assistant.ts`, `tally.ts`)

**Files:** Create `web/src/inference/text/assistant.ts`, `assistant.test.ts`, `tally.ts`, `tally.test.ts`, `index.ts` (re-exports).

**Interfaces:**
- Produces:
  - `export type AnswerSource = "device" | "cloud" | "unknown";`
  - `export type TextAnswer = { text: string; source: AnswerSource; latencyMs: number };`
  - `export type TextAssistant = { ask(prompt: string): Promise<TextAnswer> };`
  - `export function sourceOf(inferenceSource: string | undefined, forcedCloud: boolean): AnswerSource`
  - `export function createTextAssistant(deps: { ai: AI; cloudModel: () => string; forcedCloud: boolean; generate?: (model: GenerativeModel, prompt: string) => Promise<{ response: { text(): string; inferenceSource?: string } }>; clock?: () => number; tally?: TextTally }): TextAssistant`
  - `export function nanoForcedOff(search?: string): boolean` (`?nano=off`; reuse logic of `forcedOff` in `deviceModel.ts` — export it from there as `nanoForcedOff` and import, do not duplicate).
  - `export function defaultTextAssistant(): TextAssistant` — lazily builds one with `getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true })`, cloud model from `loadCloudConfig(app)` (cached promise; use `DEFAULT_MODEL` until it resolves), `forcedCloud: nanoForcedOff()`.
  - `tally.ts`: `export type TextTally = { record(s: AnswerSource): void; get(): { device: number; cloud: number }; subscribe(cb: () => void): () => void }`, `export function createTextTally(): TextTally`, `export const textTally: TextTally`, `export function useTextTally(t?: TextTally): { device: number; cloud: number }` (via `useSyncExternalStore`; `get()` returns a stable object between changes). `unknown` is not counted.

Model construction: `getGenerativeModel(ai, { mode: forcedCloud ? InferenceMode.ONLY_IN_CLOUD : InferenceMode.PREFER_ON_DEVICE, onDeviceParams: { createOptions: { expectedInputs: [{ type: "text" }] } }, inCloudParams: { model: cloudModel(), generationConfig: { temperature: 0.2 } } })`, built per call (model name may change after Remote Config loads). Text-only: `generateContent(prompt)` with a string.

- [ ] **Step 1: Failing tests:**
  - `sourceOf("on_device", false) === "device"`, `sourceOf("in_cloud", false) === "cloud"`, `sourceOf(undefined, true) === "cloud"`, `sourceOf(undefined, false) === "unknown"`.
  - `createTextAssistant` with fake `generate` returning `{ response: { text: () => "Hi", inferenceSource: "on_device" } }` and a clock 1000→1250 → `{ text: "Hi", source: "device", latencyMs: 250 }`; tally `get()` → `{ device: 1, cloud: 0 }`.
  - With `forcedCloud: true`, the model passed to `generate` was built with `mode: "only_in_cloud"` (mock `getGenerativeModel` via `vi.mock("firebase/ai")` and assert its call args); with false → `"prefer_on_device"` and `onDeviceParams.createOptions.expectedInputs` equal `[{ type: "text" }]`.
  - `generate` rejecting → `ask` rejects; tally unchanged.
  - tally: `subscribe` fires on record; `unknown` not counted.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement (and export `nanoForcedOff` from `deviceModel.ts`, keeping its `forcedOff` behaviour). **Step 4:** `npx vitest run src/inference/text src/inference/router/deviceModel.test.ts` → PASS.
- [ ] **Step 5:** Commit `feat(P36): PREFER_ON_DEVICE text assistant with source label and tally`.

### Task 4: Window and events query (`window.ts`, `useWindowEvents.ts`, eventsRepo)

**Files:** Create `web/src/ui/hub/digest/window.ts`, `window.test.ts`, `useWindowEvents.ts`; Modify `web/src/rules/eventsRepo.ts` (add `listEventsSince`), add a case in `web/src/rules/watchEvents.test.ts` style (new file `listEventsSince.test.ts`).

**Interfaces:**
- Produces:
  - `export const DAY_MS = 86_400_000;`
  - `export function lastSeenKey(hid: string): string` → `hearthguard.hubLastSeen.${hid}`
  - `export function digestWindowStart(lastSeen: number | null, now: number): number` → `lastSeen` when finite and in `[now − DAY_MS, now]`, else `now − DAY_MS`.
  - `export function readLastSeen(hid: string, storage?: Storage): number | null` / `writeLastSeen(hid: string, at: number, storage?: Storage): void` (swallow storage errors).
  - `export function useLastSeen(hid: string, hidden: boolean, storage?: Storage): number | null` — reads once on mount (that value is the window start for this visit and does not move while open); while `!hidden`, writes `Date.now()` every 30 s and on transition to hidden, and on `pagehide`.
  - `eventsRepo.ts`: `export async function listEventsSince(db: Firestore, hid: string, since: number, max = 500): Promise<EventDoc[]>` — `query(eventsCol, where("createdAt", ">=", Timestamp.fromMillis(since)), orderBy("createdAt","desc"), limit(max))` + `getDocs`.
  - `useWindowEvents.ts`: `export function useWindowEvents(hid: string, since: number, refreshKey: number, list?: typeof listEventsSince): { status: "loading" } | { status: "ready"; events: EventDoc[] } | { status: "error"; message: string }`.
  - `export const DIGEST_EVENT_LIMIT = 500;` (in `window.ts`).

- [ ] **Step 1: Failing tests** (`window.test.ts`): `digestWindowStart(null, NOW) === NOW − DAY_MS`; `(NOW − 3_600_000, NOW) === NOW − 3_600_000`; `(NOW − 2*DAY_MS, NOW) === NOW − DAY_MS`; **`garbage last-seen falls back`**: `readLastSeen` with storage holding `"abc"` → `null`, future value `NOW + 1e6` → `digestWindowStart` gives `NOW − DAY_MS`; write/read roundtrip via a fake `Storage`. `listEventsSince.test.ts` (mock `firebase/firestore` like `watchEvents.test.ts`): `where` called with `("createdAt", ">=", <Timestamp of since>)`, `limit` with 500, returns mapped docs.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** `npx vitest run src/ui/hub/digest src/rules` → PASS.
- [ ] **Step 5:** Commit `feat(P36): digest window from hub last-seen and events-since query`.

### Task 5: Digest card UI and hub wiring

**Files:** Create `web/src/ui/hub/digest/DigestCard.tsx`, `DigestCard.test.tsx`; Modify `web/src/ui/hub/HubScreen.tsx` (Deps gains `assistant?: TextAssistant`, `listEvents?: typeof listEventsSince`, `storage?: Storage`; render `<DigestCard>` above `<EventTimeline>` inside `hub-main`), `web/src/ui/hub/HybridStrip.tsx` (optional prop `text?: { device: number; cloud: number }`), `web/src/ui/hub/hub.css`.

**Interfaces:**
- Consumes: Tasks 1–4.
- Produces: `export function DigestCard(props: { hid: string; since: number; assistant: TextAssistant; list?: typeof listEventsSince; now?: () => number }): JSX.Element`.

Behaviour:
- Section `aria-label="While you were away"`, heading "While you were away", subheading `Since <HH:MM, weekday if not today> · <n> events`.
- Loads events since `since` (Task 4 hook), compacts (`compactLog`), and when `total === 0` shows "Nothing happened while you were away." with no model call. Otherwise calls `assistant.ask(digestPrompt(...))` once per load; Refresh re-fetches events and re-asks.
- Answer shows text plus a label pill: device → "On-device · Gemini Nano", cloud → "Cloud · Gemini", unknown → "Unknown source"; plus `ms(latencyMs)` from `../format`.
- Ask form: input (placeholder "Ask about your home, e.g. Did anything happen in the kitchen today?", `maxLength={MAX_QUESTION_CHARS}`), button "Ask" disabled while empty/whitespace or a call runs. Ask uses events since `now − DAY_MS` (fetch separately if `since > now − DAY_MS`, else reuse) and `askPrompt`. Answer shown below with its label.
- Busy: "Thinking…" with `role="status"`. Error: `role="alert"` message "Couldn't get an answer: <message>" and a "Retry" button re-running the failed call.
- Footer note: the exact privacy line from Global Constraints.
- `HybridStrip`: when `text` given and `device + cloud > 0`, render `<span className="muted" data-testid="text-tally">{`${device} answer(s) on-device · ${cloud} in cloud`}</span>` (pluralise "answer"/"answers" on device count) inside `hub-strip-counts`, outside the `snap.connected` branch.
- `HubBody`: `const hidden = useHidden()` already exists; `const since = digestWindowStart(useLastSeen(hid, hidden, storage), mountTime)`; `assistant ?? defaultTextAssistant()` (memoised); pass `useTextTally()` to `HybridStrip`.

- [ ] **Step 1: Failing tests** (`DigestCard.test.tsx`, fake assistant + fake list returning `demoEvents(NOW)`):
  - `renders digest with device label`: fake answer `{ text: "A fire in the Kitchen…", source: "device", latencyMs: 900 }` → text visible, "On-device · Gemini Nano" visible; assistant called once with a prompt containing "Kitchen 5".
  - `cloud label`: source `"cloud"` → "Cloud · Gemini".
  - `empty window`: list returns `[]` → "Nothing happened while you were away." and assistant not called.
  - **`empty question does not call`**: Ask button disabled with "" and "   "; clicking does nothing.
  - `ask sends question`: type "Was there a fall?" + click Ask → second call prompt contains "Was there a fall?" and `<log>`; answer rendered with label.
  - **`shows error and retry`**: assistant rejects once with `Error("offline")` → alert "Couldn't get an answer: offline"; click Retry → resolves and text shows.
  - `privacy note`: exact note text present.
  - In `HubScreen.test.tsx` (or `components.test.tsx` for the strip): `HybridStrip` with `text={{device: 2, cloud: 1}}` shows "2 answers on-device · 1 in cloud"; with `{0,0}` no `text-tally`. Existing HubScreen tests still pass with an injected fake `assistant` + `listEvents` (add them to the shared test deps so no real Firebase AI call happens).
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** `npm test` and `npx tsc --noEmit` → all PASS.
- [ ] **Step 5:** Commit `feat(P36): While you were away card and Ask box on the hub`.

### Task 6: Live verification (Done when)

- [ ] **Step 1:** Add a dev-only seeding path: `?seed=demo-digest` on the hub (only when `usingEmulators`) writes `demoEvents(Date.now())` through `createEvent`-compatible docs. Simpler alternative if rules block status fields on create: a node script `web/scripts/seedDigest.ts` using the Firestore emulator admin bypass (`@firebase/rules-unit-testing` `withSecurityRulesDisabled`). Pick whichever works; commit it.
- [ ] **Step 2:** Run the app against emulators in the lab Chrome profile (Nano available): digest labelled "On-device · Gemini Nano"; ask the four questions — "Did anything happen in the kitchen today?", "Was there a fall?", "How many false alarms were avoided?", "Did the dog get on the sofa?" — and record answers. Expected: kitchen → fire (escalated, unacknowledged), cat ×3, a dismissed false alarm; fall → yes, Hallway, acknowledged; false alarms → 1; dog → "I don't know"/not in log.
- [ ] **Step 3:** Same with `?nano=off` → labelled "Cloud · Gemini", same correctness. Strip shows the text tally.
- [ ] **Step 4:** If an answer is wrong, adjust prompt wording (Task 2) and re-run its tests; record final transcripts in the item Log at `/pick done`.
