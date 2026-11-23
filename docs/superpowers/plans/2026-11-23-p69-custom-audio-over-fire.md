# P69 Custom Audio Over-fire Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop custom audio rules from matching generic ambience and lookalike sources, with a generic prompt change measured on P53's audio clips, without moving the built-in audio rules.

**Architecture:** Add cloud prompt v7. It is v5 plus extra lines, and a "source" field filled first, only when the audio call holds a custom rule, so built-in-only calls are byte-identical to v5. The harness learns to ask custom audio rules inside the built-in call, as the app does. A quota sweep then picks flash-lite v7, or the 3.8-flash fallback for custom audio.

**Tech Stack:** TypeScript, Vite, Vitest, Firebase AI Logic (`firebase/ai`), the Chrome harness page (`tools/harness`), Python stdlib for the clip bookkeeping.

**Spec:** `docs/superpowers/specs/2026-11-23-p69-custom-audio-over-fire-design.md`

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P69` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).

## Global Constraints

- Prompt versions are append-only: v1-v6 in `web/src/inference/cloud/prompts.ts` are not edited; v7 is a new entry.
- Bar: frogs-calling and chainsaw-forest each ≥ 80% precision with ≥ 85% recall on P53's audio clips minus `gen-p53-frogs-calling-n8-1`.
- Built-in audio rules (smoke-alarm, baby-crying, glass-breaking, call-for-help): no precision or recall drop of more than 5 points against the P46 baseline.
- Live runs go to the quota project (`npm --prefix web run harness:quota`) while it is free, until Mon 2026-11-23 23:59 PT; billed runs after that are fine at this size.
- Hosted change (Remote Config `cloud_prompt_version`, any model routing, the hosting deploy): only with the owner's OK.
- Flash-lite is not repeatable at temperature 0: compare pooled repeats, never one run.

## Review Focus

- A call holding only built-in rules must send exactly v5's text and v5's schema (no `source`). The app's built-in scores rest on it. Pinned in Task 2.
- A call that mixes built-in and custom rules (the app's real case) gets the custom lines naming only the custom ids. The built-in lookalike hints and help guidance are still present. Pinned in Task 2.
- The harness "builtin" mode must not score a rule the clip has no label for; built-in clips score only built-ins. Pinned in Task 3.
- The default sweep config (`customAudioWith` absent) must plan exactly as before P69, so earlier saved sweeps stay comparable. Pinned in Task 3.
- Dropping n8-1 must leave no dangling reference: no manifest entry, licence row or file. `test:harness`'s manifest/licence checks pin it in Task 1.

---

### Task 1: Drop the mislabelled clip

**Files:**
- Modify: `tools/clipgen/review/review.json` (add the owner's verdict)
- Modify: `tools/harness/clips/manifest.json`, `tools/harness/clips/LICENSES.md:245`, `assets/generated/P53/LICENSES.md:177`
- Delete: `tools/harness/clips/audio/gen-p53-frogs-calling-n8-1.mp3`, `assets/generated/P53/gen-p53-frogs-calling-n8-1.mp3`

- [ ] **Step 1:** Add `"gen-p53-frogs-calling-n8-1": {"at": "<now UTC ISO>", "labels": {"frogs-calling": false}, "note": "frogs are audible (P69 label check)", "verdict": "wrong"}` to `review.json`, keeping its key order and indentation style.
- [ ] **Step 2:** Remove the clip's manifest entry and its two licence rows, and run `git rm` on both mp3 files (as P53 did for its six drops).
- [ ] **Step 3:** Run `npm --prefix web run test:harness`. Expected: all pass (118 passed, 1 skipped, or more), including the manifest/licence and ≥ 6 rules / ≥ 10/15 floor tests.
- [ ] **Step 4:** Run `grep -rn "frogs-calling-n8-1" tools/harness assets/generated`. Expected: no output.
- [ ] **Step 5:** Commit `fix(P69): drop gen-p53-frogs-calling-n8-1 (owner: frogs audible)`.

### Task 2: Prompt v7

**Files:**
- Modify: `web/src/inference/cloud/prompts.ts` (v7, `CloudPrompt.audioSource` type)
- Modify: `web/src/inference/cloud/verifier.ts:197` (resolve `audioSource` per call)
- Test: `web/src/inference/cloud/prompts.test.ts`, `web/src/inference/cloud/verifier.test.ts`

**Interfaces:**
- Produces: `CLOUD_PROMPTS[7]`. `CloudPrompt.audioSource?: boolean | ((input: AudioInput) => boolean)`. Exported `audioSourceFor(prompt: CloudPrompt, input: AudioInput): boolean`, used by the verifier. `LATEST_PROMPT_VERSION` stays 5 here (Task 5 flips it).

- [ ] **Step 1: Write the failing tests** in `prompts.test.ts`, `describe("prompt v7 (P69)")`:
  - `builtin-only audio is v5`: for an input whose rules are the four built-in audio rules, `CLOUD_PROMPTS[7].audio(input) === CLOUD_PROMPTS[5].audio(input)` and `audioSourceFor(CLOUD_PROMPTS[7], input) === false`.
  - `custom-only audio`: with rules `[frogs]` (`kind: "custom"`, id `frogs-calling`, detect "Frogs are calling"), the text contains `CUSTOM_AUDIO_HEADER("frogs-calling")`, each `CUSTOM_AUDIO_LINES` entry, and the source line, and `audioSourceFor` is `true`.
  - `mixed audio`: with `[...builtinAudio, frogs, chainsaw]`, the header names exactly `frogs-calling, chainsaw-forest` and no built-in id. The text still contains the smoke-alarm lookalike hint and `HELP_COUNTS`, and `audioSourceFor` is `true`.
  - `visual is v1`: `CLOUD_PROMPTS[7].visual === CLOUD_PROMPTS[1].visual`.
  - `audioSourceFor` on v5 → `false`, on v6 → `true` (the boolean form still works).

  In `verifier.test.ts`, add one test: v7 `classifyAudio` with a custom rule passes a schema whose properties include `source`, and with built-ins only it doesn't (follow the file's existing schema-capture pattern for v6).
- [ ] **Step 2:** Run `npm --prefix web test -- --run src/inference/cloud`. Expected: the new tests FAIL (`CLOUD_PROMPTS[7]` undefined).
- [ ] **Step 3: Implement v7** in `prompts.ts`, after v6, with a dated comment. The copy is fixed:

  ```ts
  export const CUSTOM_AUDIO_HEADER = (ids: string) => `The user wrote these rules themselves: ${ids}. For them:`;
  export const CUSTOM_AUDIO_LINES = [
    "- Where the microphone is (the room or place) is not evidence. Sounds you would expect there do not count unless you actually hear them.",
    "- A different source that sounds similar is not a match: another engine or motor, a different animal, bird or insect, water, wind or rain. Match only when what you hear is exactly the source the rule describes.",
  ];
  const CUSTOM_SOURCE_LINE =
    'First fill "source": every sound source you actually hear, a few words each. Then decide those rules from that list.';
  ```

  v7's audio is `lookalikeAudio(input, [...help-if-present (as v5), ...(customs.length ? ["", CUSTOM_AUDIO_HEADER(ids), ...CUSTOM_AUDIO_LINES, CUSTOM_SOURCE_LINE] : [])])`, where `customs = input.rules.filter(r => r.kind === "custom")` (check `web/src/rules/model.ts` for the custom kind's literal). `audioSource: (input) => input.rules.some(r => r.kind === "custom")`. Then add `audioSourceFor`, and in `verifier.ts` replace `{ source: prompt.audioSource }` with `{ source: audioSourceFor(prompt, input) }`. Register `7: v7`.
- [ ] **Step 4:** Run `npm --prefix web test -- --run src/inference/cloud` and `npx --prefix web tsc -p web --noEmit`. Expected: PASS, no type errors.
- [ ] **Step 5:** Commit `feat(P69): cloud prompt v7 - generic guidance for custom audio rules`.

### Task 3: Harness asks custom audio inside the built-in call

**Files:**
- Modify: `tools/harness/src/plan.ts` (`planJobs`), `tools/harness/src/sweep.ts` (`RunConfig`, validation, `PRESETS`), `tools/harness/src/main.ts` (the 4 `planJobs` call sites: 172, 384, 447, 508)
- Modify: `tools/harness/README.md` ("Custom rules (P53)" section: one bullet on `customAudioWith`)
- Test: `tools/harness/src/plan.test.ts`, `tools/harness/src/sweep.test.ts`

**Interfaces:**
- Produces: `planJobs(clips, selected, repeats, maxFrames = 5, custom: CustomRule[] = [], customAudioWith: "own" | "builtin" = "own"): Job[]` and `RunConfig.customAudioWith?: "own" | "builtin"`. The single-run page uses `"own"`.
- Produces: `PRESETS.p69`, the sweep list Task 4 runs (exact entries below).

- [ ] **Step 1: Write the failing tests** in `plan.test.ts`:
  - `builtin mode: a built-in audio clip asks customs too but scores built-ins only`: clip labelled `{ "smoke-alarm": true }`, selected = AUDIO_RULES + `frogs-calling`, custom = [frogs audio rule], mode `"builtin"`. Expect one job, `callRuleIds` = `[...AUDIO_RULES, "frogs-calling"]`, `score` = `{ "smoke-alarm": true }`.
  - `builtin mode: a custom clip is scored on its custom label`: clip labelled `{ "frogs-calling": false }`, same selection. Expect one job with the same `callRuleIds` and `score` `{ "frogs-calling": false }`.
  - `own mode is unchanged`: the same two clips in `"own"` mode give the pre-P69 jobs (built-in call `[...AUDIO_RULES]` for the first, custom call `["frogs-calling"]` for the second), matching the default with the argument omitted.

  In `sweep.test.ts`: a config with `customAudioWith: "builtin"` validates, `"other"` is rejected with an error naming the label, and `PRESETS.p69` validates with no errors.
- [ ] **Step 2:** Run `npm --prefix web run test:harness`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** In `planJobs` "builtin" mode, the audio branch makes one call `[...selectedBuiltinAudio, ...customAudio]` (score = labels on those ids; skip when the score is empty). Thread `cfg.customAudioWith` through the sweep call sites in `main.ts`. Add validation in `sweep.ts`. Add the preset, with every entry `repeats` as given:

  ```ts
  p69: [
    { label: "c-v5-lite", promptVersion: 5, rules: P53_AUDIO, repeats: 2 },
    { label: "c-v7-lite", promptVersion: 7, rules: P53_AUDIO, repeats: 2 },
    { label: "c-v7-flash", model: "gemini-3.8-flash", promptVersion: 7, rules: P53_AUDIO, repeats: 2 },
    { label: "b-v5", promptVersion: 5, rules: AUDIO_RULES, repeats: 3 },
    { label: "b-v7-mixed", promptVersion: 7, rules: [...AUDIO_RULES, ...P53_AUDIO], customAudioWith: "builtin", repeats: 3 },
  ],
  ```

  with `P53_AUDIO = ["chainsaw-forest", "frogs-calling"]`. Add a "P69" preset button next to the others.
- [ ] **Step 4:** Run `npm --prefix web run test:harness`. Expected: PASS, type check clean.
- [ ] **Step 5:** Commit `feat(P69): harness asks custom audio rules inside the built-in call (customAudioWith)`.

### Task 4: Quota sweep and the decision

**Files:**
- Create: `docs/evidence/runs/2026-11-23-p69-sweep-quota.json` (downloaded sweep JSON)

- [ ] **Step 1:** Start `HARNESS_ENV_DIR=/home/imry/Desktop/Imry/hackathons/BuildHybridAI-2026/web npm --prefix web run harness:quota` in the background. Open http://localhost:5180 in Chrome (Browser 1, the lab profile). Expected: the page loads with no manifest errors, and quota mode is shown.
- [ ] **Step 2:** Sweep mode: press the **P69** preset, then dry run. Expected: the calls are about 120×2 + 120×2 + 120×2 + 28×3 + (28+120)×3 ≈ 1250. Check this against the page's count, and that the estimate is under $1.50. Then **Run**. If App Check refuses, stop and ask the owner for the debug token step (`docs/firebase.md`).
- [ ] **Step 3:** **Download sweep JSON** and save it as `docs/evidence/runs/2026-11-23-p69-sweep-quota.json`. Copy the markdown table.
- [ ] **Step 4: Decide** from the cloud-alone column, pooled over repeats:
  - Ship **flash-lite v7** if `c-v7-lite` has both custom rules at P ≥ 80 and R ≥ 85, and `b-v7-mixed` is within 5 points of P46's pooled 2+3 numbers on every built-in P and R. Those numbers, app column: smoke 100/97, baby 100/94, glass 95/45, help 81/66. Also compare with `b-v5` from this session; if P46 and `b-v5` disagree by more than 5, say so in the Log.
  - Else, if `c-v7-flash` clears the custom bar: fallback, Task 4b.
  - Else: stop, and bring the table and the misses to the owner (`AskUserQuestion`: options for a v8 wording round, ship the best partial, or stop).
- [ ] **Step 5:** Commit `docs(P69): quota sweep run`.

### Task 4b (only if the fallback is chosen): Custom audio rules on their own model

**Files:**
- Modify: `web/src/inference/cloud/config.ts` (Remote Config key `cloud_custom_audio_model`, default `""` = the main model), `web/src/inference/router/audio.ts` (custom audio rules in their own call when that key is set), `remoteconfig.template.json`
- Test: `web/src/inference/cloud/config.test.ts`, `web/src/inference/router/audio.test.ts`

- [ ] **Step 1: Write the failing tests**:
  - `resolveCloudConfig` returns `customAudioModel: "gemini-3.8-flash"` from that raw value, and `undefined` from `""` or whitespace.
  - With `customAudioModel` set, a trigger on a mic with built-in and custom audio rules makes two classify calls: built-ins on the main model, customs on `customAudioModel`. One decision is logged per call, and both count against the cap (`tryCall` twice).
  - With it unset, there is one call, as today.
- [ ] **Step 2:** Run `npm --prefix web test -- --run src/inference`. Expected: FAIL.
- [ ] **Step 3:** Implement. `CloudConfig.customAudioModel?: string`. The router's audio deps get a second verifier for that model, built the way the main one is.
- [ ] **Step 4:** Run `npm --prefix web test -- --run`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(P69): custom audio rules can use their own cloud model`.

### Task 5: Make v7 the default and record the evidence

**Files:**
- Modify: `web/src/inference/cloud/prompts.ts` (`LATEST_PROMPT_VERSION = 7`, with a dated line in its doc comment), `remoteconfig.template.json` (`cloud_prompt_version` "7"), `web/src/inference/cloud/README.md` (prompt history line), `docs/evidence/accuracy.md` (custom-audio section with the new table)
- Test: `web/src/inference/cloud/prompts.test.ts` / `config.test.ts` (any test that pins 5 as the latest)

- [ ] **Step 1:** Change the tests that pin `LATEST_PROMPT_VERSION` to expect 7. Run them. Expected: FAIL.
- [ ] **Step 2:** Make the changes above. Run `npm --prefix web test -- --run` and `npm --prefix web run test:harness`. Expected: all pass. Record the exact counts for the Log.
- [ ] **Step 3:** Commit `feat(P69): prompt v7 is the default; accuracy report`.
- [ ] **Step 4:** Ask the owner (`AskUserQuestion`, approval): "Deploy P69 to hearthguard-2026: Remote Config cloud_prompt_version → 7 (plus cloud_custom_audio_model if 4b) and a hosting deploy?" Only on Approve: deploy the Remote Config template and hosting as `docs/firebase.md` describes, then load the hosted app once and check that Remote Config reads 7. On "Not yet": leave it pending in the Log.

---

## Addendum (2026-11-23): describe-first, after Task 4 missed the bar

The spec's amendment D. Task 5 then ships whichever of v7/v8 and model clears the bar. Task 4b stays the model fallback.

### Task 6: Prompt v8 and the two-call audio path

**Files:** `web/src/inference/cloud/prompts.ts` (v8, `CloudPrompt.describeFirst`), `web/src/inference/cloud/schema.ts` (`soundsSchema(ruleIds: string[])`: `{sounds, results?}` with `sounds` first; no `results` when `ruleIds` is empty), `web/src/inference/cloud/verifier.ts` (`classifyAudio`). Tests: `prompts.test.ts`, `schema.test.ts`, `verifier.test.ts`.

**Interfaces:** `CloudPrompt.describeFirst?: { describe(input: AudioInput): string; match(input: AudioInput, sounds: string): string }`. Here `describe` gets only the built-in rules (possibly none), and `match` gets only the custom rules. `CLOUD_PROMPTS[8]`.

- [ ] Failing tests:
  - v8 with built-ins only equals v5's audio text and makes one call with v5's schema.
  - A custom-only describe prompt contains neither the custom detect text nor the room, and asks for "sounds".
  - A mixed describe prompt keeps v5's built-in text and adds the sounds line.
  - The match prompt contains the sounds string, every custom id and detect, and the "similar source is not a match" line.
  - Verifier, mixed rules: 2 calls, the second with `parts: []` and a schema enum of custom ids only. Results come back in input order. The custom results' latency is the sum of both calls, and the first result's usage is the summed usage.
  - Verifier: a failed audio call fails all rules, and a failed text call fails only the custom rules.
  - `soundsSchema([])` has no `results`.
- [ ] Implement, run `npm --prefix web test -- --run src/inference/cloud`, then the full web suite and `test:harness`. Commit `feat(P69): prompt v8 - describe the sounds first, then match custom audio rules in a text call`.

### Task 7: Sweep 2

- [ ] Add a `PRESETS.p69b` preset: `c-v8-lite` (v8, P53_AUDIO, 2 repeats), `c-v8-flash` (3.8-flash, v8, P53_AUDIO, 2 repeats), `b-v8-mixed` (v8, AUDIO_RULES + P53_AUDIO, builtin, 3 repeats), plus a **P69b** button. Extend the "every preset parses" known prompts to include 8. Run `test:harness`, then commit.
- [ ] Reload the harness page, run **P69b**, and save the results to `docs/evidence/runs/2026-11-23-p69-sweep2-quota.json`. Decide by Task 4 Step 4's rule over v7 and v8. If nothing clears the bar, ask the owner with the full table.
