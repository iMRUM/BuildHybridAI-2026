# P94 On-device requests say English Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every on-device `LanguageModel` request (our direct calls and the SDK's) says English output, so Chrome stops warning "No output language was specified".

**Architecture:** One module holds the two Nano option objects; direct `LanguageModel.availability/create` calls and every `onDeviceParams.createOptions` use them.

**Tech Stack:** TypeScript, Vite, Vitest, Firebase AI Logic 13.4.0 (`firebase/ai`).

**Spec:** `docs/superpowers/specs/2026-11-29-p94-on-device-english-design.md`

## Global Constraints

- Output language is `en`: `expectedOutputs: [{ type: "text", languages: ["en"] }]`.
- Text inputs are tagged `languages: ["en"]`.
- Vision router stays `ONLY_ON_DEVICE` (never `PREFER_ON_DEVICE`); no behaviour change besides the options.
- Tests run from `web/`: `npx vitest run <path>`; whole suite `npm test`; types `npx tsc -b --noEmit` (or the repo's `npm run build`).

## Review Focus

1. `downloadNano` spreads the options and adds `monitor`: the spread must keep `expectedOutputs` (test asserts it).
2. `nanoAvailability` and `downloadNano` must use the same options, or availability may report a state `create` disagrees with (both use `NANO_VISION_OPTIONS`; test asserts equality).
3. The SDK mutates `onDeviceParams.createOptions` when fields are missing; shared constants are passed to it, so give each call a shallow copy (`{ ...NANO_TEXT_OPTIONS }`) to keep the constants frozen-safe. Test: constants are `Object.freeze`d and calls still succeed.
4. `probeNano` must still return "unavailable" when `availability` throws with options (existing behaviour, re-run its cases).

---

### Task 1: Shared options and the direct calls

**Files:**
- Create: `web/src/inference/nanoOptions.ts`, `web/src/inference/nanoOptions.test.ts`
- Modify: `web/src/inference/router/deviceModel.ts` (`OPTIONS`, `nanoAvailability`, `downloadNano`), `web/src/ui/hub/nanoProbe.ts`
- Test: `web/src/inference/router/deviceModel.test.ts`, `web/src/ui/hub/nanoProbe.test.ts` (create if missing)

**Interfaces:**
- Produces: `export const NANO_VISION_OPTIONS` (`expectedInputs: [{ type: "text", languages: ["en"] }, { type: "image" }]`, `expectedOutputs: [{ type: "text", languages: ["en"] }]`) and `export const NANO_TEXT_OPTIONS` (`expectedInputs: [{ type: "text", languages: ["en"] }]`, same outputs), both deep-frozen.

- [ ] **Step 1: Failing tests**
  - `nanoOptions.test.ts` "both options say English output": `expect(o.expectedOutputs).toEqual([{ type: "text", languages: ["en"] }])` for both; `Object.isFrozen` true.
  - `deviceModel.test.ts` "availability and create ask for English output": fake `LanguageModel` records args; after `nanoAvailability(g)` and `downloadNano(() => {}, g)`, both recorded args have `expectedOutputs` `[{ type: "text", languages: ["en"] }]`, and the create arg has a `monitor` function.
  - `nanoProbe.test.ts` "probe asks for English output": recorded availability arg equals `NANO_VISION_OPTIONS`; and a throwing availability gives `{ state: "unavailable" }`.
- [ ] **Step 2: Run** `npx vitest run src/inference/nanoOptions.test.ts src/inference/router/deviceModel.test.ts src/ui/hub/nanoProbe.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** the module; `deviceModel.ts` drops its local `OPTIONS` for `NANO_VISION_OPTIONS`; `nanoProbe.ts` calls `availability(NANO_VISION_OPTIONS)` (widen `LanguageModelLike` to `availability(o?: unknown)`).
- [ ] **Step 4: Run** the same command — expect PASS.
- [ ] **Step 5: Commit** `feat(P94): Nano availability and download ask for English output`.

### Task 2: SDK on-device options use the shared constants

**Files:**
- Modify: `web/src/inference/router/deviceModel.ts` (`onDeviceRunner`, `onDeviceSceneRunner`), `web/src/inference/text/assistant.ts:84-87`
- Test: `web/src/inference/text/assistant.test.ts` (line 53 expectation changes), `web/src/inference/router/deviceModel.test.ts`

**Interfaces:**
- Consumes: `NANO_VISION_OPTIONS`, `NANO_TEXT_OPTIONS` from Task 1.

- [ ] **Step 1: Failing tests**
  - `assistant.test.ts`: update the existing expectation to `createOptions` `toEqual(NANO_TEXT_OPTIONS)` (inputs tagged `en`, outputs `en`).
  - `deviceModel.test.ts` "runners build English on-device models": mock `firebase/ai` `getGenerativeModel` as assistant.test does; `onDeviceRunner(ai)` and `onDeviceSceneRunner(ai)` pass `onDeviceParams.createOptions` `toEqual(NANO_VISION_OPTIONS)` and not the same object (`not.toBe`).
- [ ] **Step 2: Run** `npx vitest run src/inference/text/assistant.test.ts src/inference/router/deviceModel.test.ts` — expect FAIL.
- [ ] **Step 3: Implement**: `createOptions: { ...NANO_VISION_OPTIONS }` in both runners, `{ ...NANO_TEXT_OPTIONS }` in the assistant.
- [ ] **Step 4: Run** the same command, then `npm test` and the type check — expect PASS.
- [ ] **Step 5: Commit** `feat(P94): SDK on-device models set English output explicitly`.

### After the tasks (handled by `/pick done P94`)

Merge to master, deploy hosting from master, open a fresh guest demo in a Chrome with Nano and check the console for "No output language was specified". No Nano Chrome: say so in the Log.
