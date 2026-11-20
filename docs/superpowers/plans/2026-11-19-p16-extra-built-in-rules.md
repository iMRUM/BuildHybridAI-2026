# P16 Extra Built-in Rules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Score and switch on the `glass-breaking` and `call-for-help` audio built-ins.

**Architecture:** Add licensed labelled clips to the P06 harness, score both rules live with the cloud verifier, tune with a new cloud prompt version only if one fails the bar, then flip `enabled` in `BUILTINS` for each rule that passes.

**Tech Stack:** TypeScript, Vitest, Vite harness page in Chrome, Firebase AI Logic (`gemini-3.5-flash-lite`), ffmpeg.

**Spec:** `docs/superpowers/specs/2026-11-19-p16-extra-built-in-rules-design.md`

## Global Constraints

- Clips are only CC0, public domain, Public Domain Mark, or generated. Each one is listed in `tools/harness/clips/LICENSES.md` and rebuilt by `clips/build.sh`.
- Pass bar per rule: precision ≥ 0.8 and recall ≥ 0.67 on the labelled set.
- Never edit an existing `CLOUD_PROMPTS` entry (v1, v2 and v3 exist; the next one is **v4**). `LATEST_PROMPT_VERSION` is currently 2.
- Total live harness spend for P16 is under $0.10. The $1.50 budget guard stays on.
- No new UI, and no changes to the router, actions or severities.

## Review Focus

1. **Speech-like negatives** (a TV, cheering, children playing) matched as `call-for-help`, which is critical and escalates. Task 1 adds at least two such negatives.
2. **Kitchen-noise negatives** (dishes, cutlery, a door slam) matched as `glass-breaking`. Task 1 adds at least two.
3. **Regression of the existing audio rules** if v4 changes the shared audio prompt. Task 3 re-scores smoke-alarm and baby-crying.
4. **Multi-rule batching.** All 4 audio rules go in one call per clip, as in the hub, so the harness run includes all four rules on every audio clip.
5. **Manifest count guard.** The repo manifest test extends its "≥3 positives and ≥3 negatives" check to the two new rules (Task 1).

---

### Task 1: Labelled clips for glass and help

**Files:**
- Modify: `tools/harness/clips/build.sh`, `tools/harness/clips/LICENSES.md`, `tools/harness/clips/manifest.json`
- Create: `tools/harness/clips/audio/*.mp3` (new clips)
- Test: `tools/harness/src/manifest.test.ts`

**Interfaces:** Produces manifest clips labelled `glass-breaking` and `call-for-help`, which Task 2 scores.

- [ ] **Step 1:** In `manifest.test.ts`, extend the id list in "has at least 3 positives and 3 negatives…" to also cover `"glass-breaking"` and `"call-for-help"`. Rename the test to "…for each scored rule".
- [ ] **Step 2:** Run `npm --prefix web run test:harness`. Expect FAIL on `glass-breaking`.
- [ ] **Step 3:** Find sources on freesound.org (CC0 only, checked on the sound's page) or Wikimedia Commons. Collect:
  - Glass positives: 2 glass shatters and 1 heavy crash.
  - Help positives: 2 people shouting "help" and 1 distressed scream.
  - New negatives: dishes or cutlery, a door slam, cheering or a crowd, children playing.
  - Also build a far, noisy variant of one glass and one help positive with `noisy`.

  Add them to `build.sh` with the existing `audio` and `noisy` helpers (6 s or shorter, mono), run `bash tools/harness/clips/build.sh`, and add one LICENSES row per file.
- [ ] **Step 4:** Add the manifest entries (`modality: "audio"`, a room, and `labels` for both new rules). Also add `"glass-breaking": false, "call-for-help": false` to the labels of every existing audio clip. Each new clip is labelled for all four audio rules where the answer is clear.
- [ ] **Step 5:** Run `npm --prefix web run test:harness`. Expect PASS.
- [ ] **Step 6:** Commit with `feat(p16): harness clips for glass-breaking and call-for-help`.

### Task 2: Live baseline score (prompt v2)

**Interfaces:** Consumes Task 1's manifest. Produces a results table and pass or fail per rule.

- [ ] **Step 1:** Start the harness with `HARNESS_ENV_DIR=<root>/web npm --prefix web run harness` (port 5180). Open it in Chrome, select model `gemini-3.5-flash-lite`, prompt v2, all 4 audio rules, all audio clips, and 2 repeats. Do a dry run and check it fits the budget.
- [ ] **Step 2:** Run it. Copy the markdown table and save the JSON to the scratchpad. If App Check rejects the calls, stop and ask the owner to register the debug token.
- [ ] **Step 3:** Compare against the bar. Write the table in the P16 item Log at close.

### Task 3 (only if a rule fails): cloud prompt v4

**Files:** `web/src/inference/cloud/prompts.ts`, `web/src/inference/cloud/prompts.test.ts`, `remoteconfig.template.json` (only if v4 wins)

- [ ] **Step 1:** Write a test in `prompts.test.ts`: `CLOUD_PROMPTS[4].audio(input)` contains the new glass and help guidance, and `CLOUD_PROMPTS[2]` output is unchanged (an existing test or a snapshot of v2 still passes).
- [ ] **Step 2:** Add v4 = `lookalikeAudio` plus a fuller description of the failing rule's lookalikes, passed as `extra` lines that apply only when that rule is active. Visual = `v1.visual`.
- [ ] **Step 3:** Run `npm --prefix web test -- prompts`. Expect PASS.
- [ ] **Step 4:** Re-score v4 on all audio clips (all 4 rules, 2 repeats). Set `LATEST_PROMPT_VERSION = 4` and the Remote Config default to 4 only if both new rules improve and smoke-alarm and baby-crying don't regress. Otherwise keep 2 and leave the failing rule off.
- [ ] **Step 5:** Commit with `feat(p16): cloud prompt v4 for glass and help`.

### Task 4: Switch on the passing rules

**Files:** `web/src/rules/builtins.ts`, `web/src/rules/builtins.test.ts`, plus any test fixture that asserts the default rule set

- [ ] **Step 1:** In `builtins.test.ts`, replace "ships the two stretch rules disabled" with "ships every built-in that passed the harness enabled". It expects the disabled list to equal `[]`, or the list of rules that failed.
- [ ] **Step 2:** Run `npm --prefix web test -- builtins`. Expect FAIL.
- [ ] **Step 3:** Set `enabled: true` on each rule that passed, and update the header comment.
- [ ] **Step 4:** Run the full suite with `npm --prefix web test` and `npm --prefix web run test:harness`. Fix any fixture that counts enabled audio rules.
- [ ] **Step 5:** Live check on the emulators: start the hub with its mic and play a glass clip near the laptop speaker. Check that a `glass-breaking` event appears in the hub's event list. Note the result.
- [ ] **Step 6:** Commit with `feat(p16): enable glass-breaking and call-for-help built-ins`.
