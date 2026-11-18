# P06 Cloud Verifier and Audio Rules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A pure cloud verifier module (visual confirm from 3–5 frames, batched audio classification, alert text) configured from Remote Config, plus a Chrome replay harness that scores it per rule within a $1.50 budget.

**Architecture:** `web/src/inference/cloud/` holds the prompt registry, response schema and parser, Remote Config loader, verifier and decision helpers. The verifier takes an injected model factory, so unit tests use a fake and the harness uses the real Firebase AI Logic SDK. `tools/harness/` is a Vite page that runs on web's own dependencies. It loads labelled clips from a manifest, extracts frames in the browser, calls the verifier, and prints per-rule precision and recall, cost and latency.

**Tech Stack:** TypeScript 7, Vite 8, Vitest 5, Firebase JS SDK 13.4 (`firebase/ai`, `firebase/remote-config`), React is not needed in the harness (plain DOM).

**Spec:** `docs/superpowers/specs/2026-11-18-p06-cloud-verifier-and-audio-rules-design.md`

**Chain instructions:**
- When execution reaches `superpowers:finishing-a-development-branch`, run `/pick done P06` first, which closes the item and then finishes the branch.
- You are already in this item's isolated worktree (`.worktrees/P06`). Do not create another worktree.

## Global Constraints

- Calls go through Firebase AI Logic only: `getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true })` with `app` from `web/src/firebase/app.ts`, and `InferenceMode.ONLY_IN_CLOUD`.
- Remote Config keys:
  - `cloud_model_name` (STRING), with the code fallback `gemini-3.5-flash-lite`;
  - `cloud_prompt_version` (NUMBER), with the latest version in code as the fallback.
- Inputs:
  - frames: 1–5 per visual call, `image/jpeg` or `image/png`, base64;
  - audio: 1 file per request, using the clip's own MIME type (`audio/webm`, `audio/mpeg`, `audio/mp3`, `audio/wav`, `audio/ogg` are accepted);
  - the total request must stay under 20 MB.
- Alert text is one sentence of at most 140 characters naming the room. Add "and no one is in the room" when `unattended === true`. It is empty when `match` is false.
- Default timeout is 15000 ms, and the default threshold is 0.5 per rule.
- P06 spends at most $1.50 on live calls. Show a dry-run estimate before every live run, log the running total in the item Log, and stop and ask the owner before going over the cap. The harness max-calls cap defaults to 60.
- Media must be CC0, public-domain or ffmpeg-generated. Every file is listed in `tools/harness/clips/LICENSES.md`, has no logos, is under ~2 MB, and the extras total under ~25 MB.
- English only. No secrets in the repo. Run `tools/check-secrets.sh --staged` before each commit.
- Do not deploy anything (no `firebase deploy`).

## Review Focus

1. **Batched audio replies out of order, or with unknown or duplicate rule ids.** Results are matched by `ruleId`, never by position. Unknown ids are ignored, the first duplicate wins, and a missing rule gives `invalid_response` for that rule only (Task 1, Task 3).
2. **A Remote Config value that is empty, non-numeric or an unknown version, or a fetch that fails offline.** The loader falls back and never throws (Task 2).
3. **A cloud call that hangs.** The verifier resolves with `timeout` at `timeoutMs` and never leaves an unresolved promise (Task 3).
4. **A caller passing 0 frames or more than 5.** 0 frames throws `RangeError` before any call is made. More than 5 keeps the 5 most recent by `atMs` (Task 3).
5. **The budget surviving a page reload.** The harness keeps P06's running spend in `localStorage`, refuses a run whose estimate would cross $1.50, and stops mid-run when the real spend reaches the cap (Task 5).

---

### Task 1: Prompt registry, response schema and parser

**Files:**
- Create: `web/src/inference/cloud/types.ts`, `web/src/inference/cloud/prompts.ts`, `web/src/inference/cloud/schema.ts`
- Test: `web/src/inference/cloud/prompts.test.ts`, `web/src/inference/cloud/schema.test.ts`

**Interfaces:**
- Consumes: `Rule`, `BuiltinRule`, `DeviceVerdict` from `web/src/rules/model.ts`; `FIRE_DETECT` and `BUILTINS` from `web/src/rules/builtins.ts`.
- Produces (in `types.ts`):
  ```ts
  export type Frame = { mimeType: "image/jpeg" | "image/png"; data: string; atMs: number };
  export type AudioClip = { mimeType: string; data: string; durationMs: number };
  export type VisualInput = { rule: Rule; frames: Frame[]; device: DeviceVerdict | null; room: string; sourceName: string; unattended: boolean | null };
  export type AudioInput = { rules: Rule[]; clip: AudioClip; room: string; sourceName: string };
  export type Usage = { inputTokens: number; outputTokens: number };
  export type CloudFailReason = "unavailable" | "quota" | "timeout" | "invalid_response";
  export type CloudResult =
    | { ok: true; ruleId: string; match: boolean; confidence: number; alertText: string; note: string; latencyMs: number; model: string; promptVersion: number; usage: Usage | null }
    | { ok: false; ruleId: string; reason: CloudFailReason; message: string; latencyMs: number; model: string; promptVersion: number; usage: Usage | null };
  export type ParsedVerdict = { ruleId: string; match: boolean; confidence: number; alertText: string; note: string };
  ```
- Produces (in `prompts.ts`): `type CloudPrompt = { visual(input: VisualInput): string; audio(input: AudioInput): string }`, `CLOUD_PROMPTS: Readonly<Record<number, CloudPrompt>>`, `LATEST_PROMPT_VERSION: number` (= 1 now), `MAX_ALERT_CHARS = 140`.
- Produces (in `schema.ts`):
  - `visualSchema(): ObjectSchema` (`{match, confidence, alertText, note}`);
  - `audioSchema(ruleIds: string[]): ObjectSchema` (`{results: [{ruleId (enumString of ruleIds), match, confidence, alertText, note}]}`);
  - `parseVisual(text: string, ruleId: string): ParsedVerdict | null`;
  - `parseAudio(text: string, ruleIds: string[]): Map<string, ParsedVerdict>`.

Prompt v1 content rules (spec §3, §5.1):
- **Visual prompt.** It states that the frames are in time order with their offsets in seconds, and includes the rule's `detect` text and the on-device verdict when present (as a hint, "may be wrong"). It defines `confidence` as "the probability that the rule matches". For fire-group rules (`detectGroup === "fire"`) it says "any open flame, including a candle, counts". For `person-fallen` it says to judge across all frames ("lying on the floor and not getting up; bending down or sitting does not count"). It asks for the alert text with the room name, and the unattended phrase when `unattended === true`.
- **Audio prompt.** It lists the rules as `- <ruleId>: <detect>`, asks for one result per listed rule, and uses the same definitions of confidence and alert text.

- [ ] **Step 1: Write the failing tests**

`prompts.test.ts`:
- `CLOUD_PROMPTS[LATEST_PROMPT_VERSION]` exists.
- The visual prompt for the `unattended-fire` built-in contains `"including a candle"`, the room name, `"no one is in the room"` when `unattended: true`, and leaves it out when `unattended: false`. It contains `"0.0 s"` and `"1.5 s"` for 4 frames whose `atMs` values are 1000/1500/2000/2500 (offsets relative to the first frame).
- The visual prompt includes the device note when `device` is set, and has no device line when it is `null`.
- The audio prompt for `[smoke-alarm, baby-crying]` contains both ids and both `detect` texts.

`schema.test.ts`:
- `parseVisual('{"match":true,"confidence":0.9,"alertText":"Fire in the Kitchen.","note":"flame"}', "unattended-fire")` returns that verdict with `ruleId` set.
- A confidence of `1.7` is clamped to `1`, and `-0.2` to `0`.
- `match:false` with a non-empty alertText comes back with `alertText === ""`.
- An alertText longer than 140 characters is cut to 140.
- Non-JSON, a missing `match`, or a string confidence returns `null`.
- `parseAudio` with results in reverse order maps them by id.
- `parseAudio` ignores an unknown id and keeps the first of two duplicates.
- With a rule missing from the reply, `parseAudio` gives a Map without that key.
- `audioSchema(["a","b"]).toJSON()` has the enum `["a","b"]` on `ruleId`.

- [ ] **Step 2: Run** `npm --prefix web test -- src/inference/cloud`. Expect it to FAIL (modules missing).
- [ ] **Step 3: Implement** `types.ts`, `prompts.ts` and `schema.ts` as specified. Build the schemas with `Schema.object/boolean/number/string/enumString/array` from `firebase/ai`.
- [ ] **Step 4: Run** the same command. Expect PASS.
- [ ] **Step 5: Commit** `feat(cloud): prompt registry v1, response schemas and strict parser`.

### Task 2: Remote Config loader and template

**Files:**
- Create: `web/src/inference/cloud/config.ts`
- Modify: `remoteconfig.template.json` (add `cloud_prompt_version`)
- Test: `web/src/inference/cloud/config.test.ts`

**Interfaces:**
- Consumes: `LATEST_PROMPT_VERSION` and `CLOUD_PROMPTS` from Task 1.
- Produces:
  - `type CloudConfig = { modelName: string; promptVersion: number; source: "remote" | "default" }`
  - `DEFAULT_MODEL = "gemini-3.5-flash-lite"`
  - `resolveCloudConfig(raw: { modelName: string | undefined; promptVersion: string | undefined; fromRemote: boolean }): CloudConfig` (pure)
  - `loadCloudConfig(app: FirebaseApp): Promise<CloudConfig>`. It uses `getRemoteConfig`, sets `defaultConfig` for both keys and `settings.minimumFetchIntervalMillis` (60 000 in DEV, 3 600 000 otherwise), calls `fetchAndActivate` inside try/catch, reads with `getValue(...).asString()` and `getSource()`, and passes the result to `resolveCloudConfig`.

- [ ] **Step 1: Write the failing tests** for `resolveCloudConfig`:
  - `{ "gemini-3.8-flash", "1", true }` → `{ modelName: "gemini-3.8-flash", promptVersion: 1, source: "remote" }`.
  - An empty or whitespace model → `DEFAULT_MODEL`.
  - `"abc"`, `""`, `"1.5"` or `"999"` (not in `CLOUD_PROMPTS`) → `LATEST_PROMPT_VERSION`, with `console.warn` called (spy) for `"999"`.
  - `fromRemote: false` → `source: "default"`.
- [ ] **Step 2: Run** `npm --prefix web test -- src/inference/cloud/config`. Expect FAIL.
- [ ] **Step 3: Implement** `config.ts`. Add to the template:
  ```json
  "cloud_prompt_version": { "defaultValue": { "value": "1" }, "description": "Cloud verifier prompt version (web/src/inference/cloud/prompts.ts)", "valueType": "NUMBER" }
  ```
  Leave `cloud_model_name` for Task 7. Check the template is still valid JSON: `node -e "JSON.parse(require('fs').readFileSync('remoteconfig.template.json'))"`.
- [ ] **Step 4: Run** the tests. Expect PASS.
- [ ] **Step 5: Commit** `feat(cloud): Remote Config model name and prompt version`.

### Task 3: Verifier

**Files:**
- Create: `web/src/inference/cloud/verifier.ts`
- Test: `web/src/inference/cloud/verifier.test.ts`

**Interfaces:**
- Consumes: the types, prompts and schemas from Task 1; `CloudConfig` from Task 2.
- Produces:
  - `type ModelCall = (args: { model: string; prompt: string; parts: { inlineData: { mimeType: string; data: string } }[]; schema: ObjectSchema; timeoutMs: number }) => Promise<{ text: string; usage: Usage | null }>`
  - `firebaseModelCall(ai: AI): ModelCall`. For each call it runs `getGenerativeModel(ai, { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams: { model, generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0 } } }, { timeout: timeoutMs })`, then `generateContent([prompt, ...parts])`. It reads `response.text()` and `usageMetadata` (`inputTokens = promptTokenCount`; `outputTokens = candidatesTokenCount + (thoughtsTokenCount ?? 0)`). Turn thinking down to the lowest level the SDK's `ThinkingConfig` typing allows for the model, and check the field names against `node_modules/@firebase/ai/dist/ai-public.d.ts`.
  - `createCloudVerifier(opts: { call: ModelCall; config: CloudConfig; timeoutMs?: number }): { verifyVisual(input: VisualInput): Promise<CloudResult>; classifyAudio(input: AudioInput): Promise<CloudResult[]>; config: CloudConfig }`
  - `classifyError(err: unknown): { reason: CloudFailReason; message: string }`. It maps:
    - `AIError` with `customErrorData.status === 429`, or a message matching `/quota|resource.?exhausted|429/i` → `quota`;
    - `/timeout|abort/i` → `timeout`;
    - `AIErrorCode.PARSE_FAILED` or `RESPONSE_ERROR` (including a blocked response) → `invalid_response`;
    - anything else (App Check, network, 403) → `unavailable`.

Behaviour:
- The verifier never rejects for model or network errors.
- It wraps the call in its own `timeoutMs` timer (`Promise.race`), so a hung SDK call still resolves as `timeout`.
- `latencyMs` is measured around the call. `model` and `promptVersion` come from `config`.
- `verifyVisual`:
  - throws `RangeError` when `frames.length === 0`;
  - sorts the frames by `atMs`, keeps the last 5, and sends each as `inlineData`;
  - returns `invalid_response` when `parseVisual` gives `null`.
- `classifyAudio`:
  - throws `RangeError` on an empty `rules` list;
  - makes one call;
  - returns results in input order, from `parseAudio`. A missing rule gets `invalid_response`, and on failure every rule gets the same failure reason.
  - Only one of the results carries `usage`: the first entry, so totals are not double-counted.

- [ ] **Step 1: Write the failing tests** with a fake `ModelCall` (`vi.fn`):
  - The visual happy path returns `ok: true`, with `model`/`promptVersion` from the config and `usage` passed through.
  - The fake receives 4 `inlineData` parts for 4 frames.
  - For 7 frames given out of order, it receives the 5 with the highest `atMs`, in ascending order.
  - 0 frames → `RangeError`, and the fake is not called.
  - A fake rejecting with `new AIError("fetch-error", "x", { status: 429 })` → `reason: "quota"`.
  - Rejecting with an App Check message → `unavailable`.
  - The fake returning `"not json"` → `invalid_response`.
  - A hung fake (a promise that never settles) with `vi.useFakeTimers()` and `timeoutMs: 15000`: advancing 15000 ms resolves with `timeout`.
  - Audio: the fake replies for `smoke-alarm` only while `[smoke-alarm, baby-crying]` were asked, giving `[ok smoke-alarm, invalid_response baby-crying]` in input order with one call made. On a 429 failure, both are `quota`. `usage` is non-null only on the first entry.
  - `classifyError(new Error("Request timeout"))` → `timeout`.
- [ ] **Step 2: Run** `npm --prefix web test -- src/inference/cloud/verifier`. Expect FAIL.
- [ ] **Step 3: Implement** `verifier.ts`.
- [ ] **Step 4: Run** the tests, then `npm --prefix web run build` (type check). Expect PASS.
- [ ] **Step 5: Commit** `feat(cloud): cloud verifier for visual candidates and batched audio`.

### Task 4: Decision helpers, public index, README

**Files:**
- Create: `web/src/inference/cloud/decide.ts`, `web/src/inference/cloud/index.ts`, `web/src/inference/cloud/README.md`
- Test: `web/src/inference/cloud/decide.test.ts`

**Interfaces:**
- Consumes: `CloudResult` (Task 1); `CloudVerdict` from `web/src/rules/model.ts`.
- Produces:
  - `CLOUD_THRESHOLDS: Readonly<Record<string, number>>` (built-in ids; Task 7 tunes them);
  - `DEFAULT_THRESHOLD = 0.5`;
  - `thresholdFor(ruleId: string): number`;
  - `decide(result: CloudResult, threshold?: number): "confirmed" | "dismissed" | "undecided"`;
  - `toCloudVerdict(result: Extract<CloudResult, { ok: true }>): CloudVerdict` (`{ match, confidence, note, latencyMs }`; it passes `match` through raw, and `decide` makes the decision);
  - `index.ts` re-exports Tasks 1–4's public names (`createCloudVerifier`, `firebaseModelCall`, `loadCloudConfig`, `decide`, `toCloudVerdict`, `thresholdFor`, the types).
- The README (≤ 40 lines) says how P08 uses the module: load the config once, create the verifier, then `decide` → `recordCloudVerdict(db, hid, eventId, toCloudVerdict(r), status, r.alertText)`. **On `undecided`, keep the device-only outcome for critical rules (fail open) and log the reason.** It also explains how prompt versions and Remote Config relate (spec §5.1).

- [ ] **Step 1: Write the failing tests:**
  - `decide` for `match:true` at 0.6 with threshold 0.5 → `confirmed`;
  - `match:true` at 0.4 → `dismissed`;
  - `match:false` at 0.9 → `dismissed`;
  - `ok:false` → `undecided`;
  - `thresholdFor("unknown-custom")` → `0.5`;
  - `toCloudVerdict` drops `alertText`/`model`/`usage` and keeps the 4 `CloudVerdict` keys exactly (`Object.keys` sorted equals `["confidence","latencyMs","match","note"]`).
- [ ] **Step 2: Run** `npm --prefix web test -- src/inference/cloud/decide`. Expect FAIL.
- [ ] **Step 3: Implement** the files above.
- [ ] **Step 4: Run** `npm --prefix web test` (whole suite) and `npm --prefix web run build`. Expect PASS.
- [ ] **Step 5: Commit** `feat(cloud): verdict decision, public index and usage notes`.

### Task 5: Harness core (manifest, metrics, budget), with wiring and tests

**Files:**
- Create:
  - `tools/harness/vite.config.ts`, `tools/harness/tsconfig.json`
  - `tools/harness/src/manifest.ts`, `tools/harness/src/metrics.ts`, `tools/harness/src/budget.ts`, `tools/harness/src/pricing.ts`
  - Tests: `tools/harness/src/{manifest,metrics,budget}.test.ts`
- Modify: `web/package.json` scripts: `"harness": "vite --config ../tools/harness/vite.config.ts"` and `"test:harness": "vitest run --config ../tools/harness/vite.config.ts"`.

**Interfaces:**
- Produces:
  - `type ClipEntry = { id: string; file: string; modality: "visual" | "audio"; labels: Record<string, boolean>; room: string; unattended?: boolean; frames?: { startSec: number; count: number; spacingMs: number }; note?: string }`
  - `validateManifest(json: unknown, knownRuleIds: string[]): { clips: ClipEntry[]; errors: string[] }`. It checks for duplicate ids, a `labels` key that is not a known rule, a visual video clip without `frames`, `frames.count` outside 1–5, audio with `frames`, and an empty `labels`.
  - `type Outcome = { clipId: string; ruleId: string; label: boolean; result: CloudResult }`
  - `type RuleStats = { ruleId: string; tp: number; fp: number; fn: number; tn: number; errors: number; invalid: number; precision: number | null; recall: number | null; p50Ms: number | null; p95Ms: number | null; enough: boolean }`
  - `scoreRun(outcomes: Outcome[], thresholdFor: (id: string) => number): RuleStats[]`. It uses `decide`. `undecided` counts as `errors` (or `invalid` for `invalid_response`) and is left out of the TP/FP/FN/TN counts. `precision` is `null` when tp+fp = 0, and `recall` is `null` when tp+fn = 0. `enough` is ≥ 3 positives and ≥ 3 negatives among the labels.
  - `toMarkdown(stats: RuleStats[], meta: { model: string; promptVersion: number; date: string; costUsd: number; thresholds: Record<string, number> }): string`. Rules with `!enough` show "n too small".
  - `PRICES: Record<string, { inPerM: number; outPerM: number }>` and `PRICES_CHECKED: string` (date). Look up the current Gemini Developer API paid-tier prices for `gemini-3.5-flash-lite` and `gemini-3.8-flash` with WebFetch or WebSearch, and note the source URL in a comment.
  - `costUsd(usage: Usage, model: string): number`. It throws on an unknown model, so the harness refuses to run a model it cannot price.
  - `estimateCall(kind: "visual" | "audio", frames: number, audioSec: number): Usage`. It is a conservative estimate: 1300 input tokens per frame, 32 per audio second, 600 prompt and 300 output. Task 7 recalibrates it from real usage.
  - `type Budget = { capUsd: number; spentUsd(): number; add(usd: number): void; canAfford(estUsd: number): boolean }`
  - `createBudget(storage: Pick<Storage, "getItem" | "setItem"> | null, capUsd = 1.5): Budget`. The key is `hearthguard.p06.spentUsd`. `getItem` and `setItem` are wrapped in try/catch, and a null or throwing storage falls back to in-memory.

Wiring requirements:
- `vite.config.ts` sets `root` to `tools/harness` and `server.fs.allow` to the repo root, so clips can be served from `/assets/...` and `/tools/harness/clips/...`. Use `resolve.dedupe: ["firebase"]`, plus whatever aliasing makes imports of `firebase/*` and `vitest` from `tools/harness/src` resolve to `web/node_modules`.
- Its `test` block includes `src/**/*.test.ts`, with environment `node`.

- [ ] **Step 1: Write the failing tests:**
  - **manifest:** a valid entry passes. Each listed error case gives a message naming the clip id.
  - **metrics:** 3 TP, 1 FP, 1 FN, 2 TN at threshold 0.5 → precision 0.75, recall 0.75. A `quota` result counts in `errors` and nowhere else. `invalid_response` counts in `invalid`. With no positives, `recall` is `null`. `toMarkdown` contains `| unattended-fire |` and `n too small` for a rule with 2 positives.
  - **budget:** `add(0.4)` twice and then a new `createBudget` on the same fake storage gives `spentUsd() === 0.8`. At 1.4 spent, `canAfford(0.2)` is false. A storage whose `getItem` throws still works in memory.
  - **pricing:** `costUsd` on an unknown model throws.
- [ ] **Step 2: Run** `npm --prefix web run test:harness`. Expect FAIL (modules missing). If it fails for wiring reasons instead, fix the wiring first.
- [ ] **Step 3: Implement** the files above.
- [ ] **Step 4: Run** `npm --prefix web run test:harness` and `npm --prefix web test`. Expect both to PASS.
- [ ] **Step 5: Commit** `feat(harness): manifest, per-rule metrics, budget and pricing`.

### Task 6: Harness page and clip set

**Files:**
- Create: `tools/harness/index.html`, `tools/harness/src/main.ts`, `tools/harness/src/media.ts`, `tools/harness/README.md`, `tools/harness/clips/manifest.json`, `tools/harness/clips/LICENSES.md`, `tools/harness/clips/build.sh` (ffmpeg-generated extras, reproducible), plus the media in `tools/harness/clips/`.
- Bring in (same blobs, same paths): `git checkout P04-demo-footage-and-sounds-items-p04-demo-f -- assets/demo/fire-unattended.mp4 assets/demo/baby-crying.mp3 assets/demo/smoke-alarm.mp3`

**Interfaces:**
- Consumes: Tasks 1–5 (`createCloudVerifier`, `firebaseModelCall`, `loadCloudConfig`, `CLOUD_PROMPTS`, `BUILTINS`, `validateManifest`, `scoreRun`, `toMarkdown`, `createBudget`, `costUsd`, `estimateCall`).
- Produces:
  - `extractFrames(url: string, spec: { startSec: number; count: number; spacingMs: number }): Promise<Frame[]>`. It uses `<video>` seek and canvas, scales the long side to 640 px, and encodes `image/jpeg` at 0.8. An image file gives 1 frame.
  - `loadAudio(url: string): Promise<AudioClip>`. It fetches the file, reads the MIME type from the extension (`.mp3` → `audio/mpeg`, `.wav` → `audio/wav`, `.webm` → `audio/webm`, `.ogg` → `audio/ogg`), and gets the duration from an `<audio>` element.

Page behaviour (plain DOM):
- On load it calls `loadCloudConfig(app)`, then shows the active model, the prompt version and their source, and the manifest validation errors if there are any.
- **Controls:**
  - the model (a select of the Remote Config value, `DEFAULT_MODEL`, `gemini-3.8-flash`, plus free text);
  - the prompt version (the `CLOUD_PROMPTS` keys);
  - rule checkboxes;
  - repeats (1–3);
  - threshold inputs prefilled from `thresholdFor`;
  - max calls (default 60).
- **Dry run** shows the number of calls, the estimated USD, the P06 spent total and what would remain against the $1.50 cap. **Run** is disabled until a dry run has been done with the current settings and the estimate fits the budget.
- **Calls.**
  - One `verifyVisual` per visual clip per fire question. The `unattended-fire` rule is used with `unattended` from the clip, so one fire call scores whichever fire rule the clip is labelled for.
  - One `verifyVisual` per visual clip for `person-fallen` when it is labelled.
  - One `classifyAudio` per audio clip, with the selected audio rules.
  - Calls run sequentially. After each one, the real cost from `usage` is added to the budget, and the run stops when the next estimate no longer fits or the max calls is reached.
- **Output:** a per-rule table and a per-clip table (verdict, confidence, alert text, note, latency, cost), plus **Copy as markdown** (`toMarkdown`) and **Download JSON** (all outcomes and meta).
- **Clip set** (spec §5.2 minimum):
  - fire: 2–3 extra positives, one with a candle; 4+ negatives (steam or kettle, orange lamp or sunset, a red or orange object, an empty room);
  - fall: 1–2 positives if CC0 or public-domain material exists, plus negatives (sitting, bending down, on a sofa);
  - audio: smoke-alarm and baby variants (noise mixed in, lower level, via `build.sh`), plus negatives (speech, music, dog bark, microwave beep, kettle whistle, cat meow).
  - Source from Wikimedia Commons (PD/CC0) or Freesound (CC0), or generate with ffmpeg. Download into the scratchpad first, check the licence on the source page, then trim and compress into `clips/`.
  - `LICENSES.md` gets one row per file (and the three P04 files), using P04's columns.
- The README covers how to run it (`npm --prefix web run harness`, the debug token as in `docs/firebase.md`), the budget rules, and how to add clips.

- [ ] **Step 1: Build the clip set and manifest.** Check: run `validateManifest` over the real manifest in a test (`manifest.test.ts`: "repo manifest is valid and every file exists"), and `du -ch tools/harness/clips | tail -1` is under 25M.
- [ ] **Step 2: Implement** `media.ts`, `main.ts` and `index.html`.
- [ ] **Step 3: Run** `npm --prefix web run test:harness`, `npm --prefix web test` and `npm --prefix web run build`. Expect PASS.
- [ ] **Step 4: Smoke-test the page without spending.** Start `npm --prefix web run harness` (in the background) and open it in Chrome via the Chrome tools. Check that the config line renders, there are no manifest errors, the dry run shows a call count and an estimate, and frames extract (show thumbnails of the first visual clip's frames on the page).
- [ ] **Step 5: Commit** `feat(harness): replay page and licensed clip set` (run `tools/check-secrets.sh --staged` first).

### Task 7: Live tuning run and results

**Files:**
- Modify: `web/src/inference/cloud/prompts.ts` (new versions only), `web/src/inference/cloud/decide.ts` (`CLOUD_THRESHOLDS`), `tools/harness/src/pricing.ts` (`estimateCall` calibration), `remoteconfig.template.json` (`cloud_model_name` default and `cloud_prompt_version` default set to the winners), `docs/queue/items/P06-cloud-verifier-and-audio-rules.md` (Log)

- [ ] **Step 1: Check the App Check debug token.** Open the harness in Chrome. If the console prints a new debug token for this origin, stop and ask the owner to register it (or do it in the Firebase console via Chrome, with their OK). One tiny live call (1 audio clip, 1 rule) must return `ok: true`. Record its real cost and recalibrate `estimateCall`.
- [ ] **Step 2: Baseline.** Run prompt v1 on `gemini-3.5-flash-lite` over the whole clip set, after a dry run. Paste the markdown into the item Log along with the running spend.
- [ ] **Step 3: Tuning rounds** (until the total reaches about $1.10). For each miss, read the note, then write prompt v(n+1) (a new registry entry; never edit an old one) and/or adjust the thresholds, rerun, and log the table and spend.
- [ ] **Step 4: Comparison.** Run the best version once on `gemini-3.8-flash` and log it. Pick the model: flash-lite unless 3.8-flash is clearly better on the critical rules (unattended fire, smoke alarm). Write the reason in the Log.
- [ ] **Step 5: Lock in the result.** Set `LATEST_PROMPT_VERSION`, the template defaults and `CLOUD_THRESHOLDS` to the winners. Run `npm --prefix web test`, `npm --prefix web run test:harness` and `npm --prefix web run build`. Expect PASS. Commit `tune(cloud): prompt vN, thresholds and model from harness runs`.

The total live spend must stay ≤ $1.50. Before any run whose estimate would cross it, stop and ask.
