# P101 Nano answer count Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every on-device Nano check answers every question, so "Check failed" from short replies goes to 0.

**Architecture:** The Nano JSON constraint pins `answers` to exactly N items (N = the camera's question count), using one cached Firebase AI model per N because `@firebase/ai` 3.1.0 reads `responseConstraint` from the model. The router passes N to the runner. The shared reply parser reads answers by position when a reply has exactly N well-formed items but repeats a `q`.

**Tech Stack:** TypeScript, Vitest, `firebase/ai` 3.1.0 (`InferenceMode.ONLY_ON_DEVICE`), Chrome `LanguageModel`.

**Spec:** `docs/superpowers/specs/2026-11-30-p101-nano-answer-count-design.md`

## Global Constraints

- `DEVICE_JSON_SCHEMA` and `DEVICE_PROMPT_VERSION` stay byte-identical (the pre-P72 fixture test in `devicePrompt.test.ts` pins `DEVICE_JSON_SCHEMA`).
- Cloud vision (`cloudVisionRunner`, `deviceCloudSchema`) and the scene runner (`onDeviceSceneRunner`) are unchanged.
- No new details-panel copy.
- The temporary `[P101-diag]` lines in `router.ts` are never committed. Before Task 1 they are saved to the scratchpad as `p101-diag.patch` and removed from the tree; Task 3 reapplies the patch for the live run and removes it again. Stage files by path.
- Tests: `cd web && npx vitest run <file>`; full suite `cd web && npm test`; build `cd web && npm run build`.

## Review Focus

- A camera with presence only (0 questions) still works: no `minItems: 0` model is needed; it uses the uncounted `DEVICE_JSON_SCHEMA` model.
- A camera's rule set changes between checks (2 questions, then 3): each call uses the model for its own count, never a stale one.
- A correct reply with answers out of order (`q2, q1`) is read by `q`, not by position.
- A reply with N items where one is malformed (missing `match`) is not position-mapped: the missing question stays unanswered as today.
- Cloud vision replies go through the same parser; the position fallback applies there too, which is harmless (same prompt numbering).

---

### Task 1: Counted schema and per-count on-device models

**Files:**
- Modify: `web/src/inference/router/devicePrompt.ts` (next to `DEVICE_JSON_SCHEMA`, line 59)
- Modify: `web/src/inference/router/deviceModel.ts` (`FrameRunner` line 14, `onDeviceRunner` lines 70-85)
- Modify: `web/src/inference/router/router.ts` (`check()`, the `args` object at line ~533)
- Test: `web/src/inference/router/devicePrompt.test.ts`, `web/src/inference/router/deviceModel.runners.test.ts`, `web/src/inference/router/router.test.ts`

**Interfaces:**
- Produces: `deviceJsonSchema(n?: number): object` in `devicePrompt.ts`. With `n` undefined or `< 1` it returns `DEVICE_JSON_SCHEMA` itself. With `n >= 1` it returns a copy where `properties.answers.minItems = properties.answers.maxItems = n` and `properties.answers.items.properties.q = { type: "integer", minimum: 1, maximum: n }`.
- Produces: `FrameRunner` args gain `questions?: number` (the camera's question count). `onDeviceRunner` builds the uncounted model eagerly (so the P94 runners test still sees one `getGenerativeModel` call at construction) and a counted model lazily per `questions` value, cached in a `Map<number, GenerativeModel>`.
- Produces: `router.ts` `check()` passes `questions: questions.length` in the device `args`.

- [ ] **Step 1: Write the failing tests**

In `devicePrompt.test.ts`, `describe("deviceJsonSchema (P101)")`:
- `it("pins the answer count")`: `deviceJsonSchema(3)` has `properties.answers.minItems === 3`, `maxItems === 3`, `items.properties.q` equal to `{ type: "integer", minimum: 1, maximum: 3 }`, and `required` still `["answers", "peopleVisible"]`.
- `it("without a count is DEVICE_JSON_SCHEMA")`: `deviceJsonSchema()` and `deviceJsonSchema(0)` are `toBe(DEVICE_JSON_SCHEMA)`; after calling `deviceJsonSchema(2)`, `JSON.stringify(DEVICE_JSON_SCHEMA)` is unchanged (no mutation).

In `deviceModel.runners.test.ts`, `describe("onDeviceRunner per question count (P101)")`, with `getGenerativeModel` mocked to return `{ params, generateContent: vi.fn(async () => ({ response: { text: () => "{}" } })) }` and `getGenerativeModel.mockClear()` first:
- `it("uses a model whose constraint has the call's count")`: build the runner, call it with `questions: 2`, then `questions: 3`, then `questions: 2`. Expect `getGenerativeModel` calls = 3 (uncounted + 2 + 3), the model for each call's `responseConstraint.properties.answers.maxItems` equal to that call's count, and the second `questions: 2` call reusing the first model's `generateContent`.
- `it("without a count uses the uncounted model")`: call with no `questions` and with `questions: 0`; expect only the construction-time model's `generateContent` called, and its `responseConstraint` `toBe(DEVICE_JSON_SCHEMA)`.

In `router.test.ts`: `it("passes the camera's question count to the device runner (P101)")`. Use the file's existing harness for a camera with N visual rules; assert the `device` stub was called with `expect.objectContaining({ questions: N })`, where N is `buildQuestions(visualRules).length` for that camera (fire rules collapse into one).

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd web && npx vitest run src/inference/router/devicePrompt.test.ts src/inference/router/deviceModel.runners.test.ts src/inference/router/router.test.ts`
Expected: FAIL (`deviceJsonSchema` is not exported; no `questions` in args).

- [ ] **Step 3: Implement `deviceJsonSchema`, the per-count models and the router argument**

`deviceJsonSchema` builds a fresh object (structured clone of `DEVICE_JSON_SCHEMA`, then set the three fields). `onDeviceRunner` picks `n = args.questions`, uses the eager model when `!n || n < 1`, else `cache.get(n) ?? create`. Leave the P94 test's construction-time expectation (2 calls for two runners) passing.

- [ ] **Step 4: Run the tests to verify they pass**

Run: the Step 2 command. Expected: PASS, including the pre-P72 fixture test.

- [ ] **Step 5: Commit**

```bash
git add web/src/inference/router/devicePrompt.ts web/src/inference/router/devicePrompt.test.ts web/src/inference/router/deviceModel.ts web/src/inference/router/deviceModel.runners.test.ts web/src/inference/router/router.ts web/src/inference/router/router.test.ts
git commit -m "fix(P101): Nano's schema pins the answer count per camera"
```

### Task 2: Position fallback in `parseDeviceReply`

**Files:**
- Modify: `web/src/inference/router/devicePrompt.ts` (`parseDeviceReply`, line ~106)
- Test: `web/src/inference/router/devicePrompt.test.ts`

**Interfaces:**
- Consumes: nothing from Task 1.
- Produces: `parseDeviceReply` keeps its signature and return type. New rule: let `wellFormed` be the `raw.answers` items that pass the existing shape check (object, numeric `q`, boolean `match`, numeric `confidence`). If `wellFormed.length === questions.length` and reading by `q` leaves any question unanswered, rebuild `answers` by position: `wellFormed[i]` answers `questions[i].q` (its own `q` is replaced). Box handling (P72) follows the same per-answer rule as now.

- [ ] **Step 1: Write the failing tests**

In `devicePrompt.test.ts`, `describe("parseDeviceReply position fallback (P101)")`, with three questions `qs3` built from three visual rules (fire, fall, a custom rule):
- `it("reads a repeated q by position")`: answers `[{q:1,match:false,...},{q:2,match:false,...},{q:1,match:true,confidence:0.9,...}]` → `ok`, `unanswered` `[]`, `answers.get(3)?.match === true`, `answers.get(3)?.q === 3`.
- `it("keeps q order when every q is present")`: answers with `q` `2, 1, 3` and distinct `match` values → each `answers.get(k)` is the item whose `q` was `k`.
- `it("does not position-map a malformed item")`: answers `[{q:1,…},{q:1,…},{q:2, confidence:0.5, note:""}]` (the third has no `match`, so only 2 well-formed items for 3 questions) → `unanswered` `toEqual([2, 3])`.
- `it("leaves a short reply short")`: the existing P38 case, one answer for three questions → `unanswered` `[2, 3]`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd web && npx vitest run src/inference/router/devicePrompt.test.ts`
Expected: FAIL on "reads a repeated q by position" (today `unanswered` is `[3]`).

- [ ] **Step 3: Implement the fallback in `parseDeviceReply`**

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd web && npx vitest run src/inference/router/` — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/src/inference/router/devicePrompt.ts web/src/inference/router/devicePrompt.test.ts
git commit -m "fix(P101): a reply that repeats a question is read by position"
```

### Task 3: Full suite, build, and the live 7-camera check

**Files:** none changed (evidence goes in the item Log at `/pick done`).

- [ ] **Step 1:** `cd web && npm test` → all pass except the known 1 expected fail. `cd web && npm run build` → ok.
- [ ] **Step 2:** `git apply <scratchpad>/p101-diag.patch`, then: local hub (emulators + `npx vite --port 5173`) in the owner's Chrome with Nano, demo with the 4 home cameras + Baby crying + Dangerous waves + Calm waves. Keep the uncommitted `[P101-diag]` lines and the in-page `LanguageModel` logging hook. Run until at least 50 on-device checks. Expected: 0 `[P101-diag] unanswered`, 0 `[P101-diag] threw`/`parse`, every Nano reply has exactly N answers, and the details' "Checks that failed" reads 0.
- [ ] **Step 3:** `git apply -R <scratchpad>/p101-diag.patch`; `git status --short` shows no change to `router.ts`.
