# P109 P98 Review Minors Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix P98's five review minors in the offline TTS tools (clipgen, mediagen, voiceeval).

**Architecture:** Each fix goes where its bug is. Python tools are tested with their existing fake-curl harnesses; voiceeval with vitest.

**Tech Stack:** Python 3 (clipgen, mediagen), bash test harness, TypeScript + vitest (voiceeval).

**Spec:** `docs/superpowers/specs/2026-11-30-p109-p98-review-minors-design.md`

## Global Constraints

- No billed calls and no hosted deploy. Every test runs offline against the fakes.
- English only; no keys or secrets in the repo.
- Already in the item's worktree: do not create another. Ask with `AskUserQuestion`. Run `/pick done P109` before `superpowers:finishing-a-development-branch`.

## Review Focus

1. Mediagen with the default project (the quota one) and no flag must still run as before: the existing `test_generate.py` suite covers this, since it sets no `CLIPGEN_PROJECT`.
2. Mediagen `--dry-run` on a billed project must still send nothing and succeed (dry runs never call `check_project`): Task 1 test.
3. A clipgen TTS prompt with no ": " at all ("Help me") must still be spoken whole: existing `tts_body_no_style` covers it.
4. A voiceeval style with no colon ("clear and firm", the app's `TTS_STYLE`) must be sent unchanged: Task 3 test.
5. Running voices with `phrases=N` larger than `PHRASES.length` reports the real count: Task 3 test.

---

### Task 1: Billing flag help and mediagen project check

**Files:**
- Modify: `tools/clipgen/generate.py:301` (help), `tools/mediagen/generate.py:221` (help) and `:250` (add `cg.check_project()` after `cg.check_deadline(cg.now())`)
- Test: `tools/clipgen/generate.test.sh`, `tools/mediagen/test_generate.py`

- [ ] **Step 1: Write the failing tests**
  - `generate.test.sh`, new case `billed_help`: `python3 "$script" --help` output contains `any project but the quota one`.
  - `test_generate.py`:
    - `test_help_names_billed_projects`: `run_gen("--help")` stdout contains `any project but the quota one`.
    - `test_billed_project_refused`: with `CLIPGEN_PROJECT=hearthguard-2026` in the env, `run_gen("m1")` returns 3, stderr contains `--i-know-its-billed`, and `urls() == []`.
    - `test_billed_project_override`: the same with `--i-know-its-billed` returns 0, and a URL contains `projects/hearthguard-2026/`.
    - `test_billed_project_dry_run`: the same with `--dry-run` returns 0, and `urls() == []`.
  - Give `run_gen` an optional `project=None` keyword that sets `CLIPGEN_PROJECT`.
- [ ] **Step 2: Run them and watch them fail.** Run `bash tools/clipgen/generate.test.sh` and `python3 -m unittest tools/mediagen/test_generate.py -v`. Expected: `billed_help`, the help test and the refused test FAIL.
- [ ] **Step 3: Implement.** Both helps read `allow billed calls: after the quota deadline, or on any project but the quota one`. Mediagen calls `cg.check_project()` right after `cg.check_deadline(...)`.
- [ ] **Step 4: Run both suites.** Expected: all pass.
- [ ] **Step 5: Commit** `fix(P109): billed-flag help names non-quota projects; mediagen refuses them too`.

### Task 2: clipgen refuses a TTS prompt with nothing to say

**Files:**
- Modify: `tools/clipgen/generate.py` `main()`, after the unknown-clip check and before `--dry-run`
- Test: `tools/clipgen/generate.test.sh`

- [ ] **Step 1: Write the failing test** `tts_empty_text_refused`: a separate prompts file with `{"name": "t4", "kind": "tts", "voice": "Kore", "prompt": "Shout: "}`. Run `t4`. Expect exit 2, `err` contains `t4` and `nothing to say`, and `calls "$d" :generateContent` is `0`. Also run with `--dry-run`: exit 2.
- [ ] **Step 2: Run it and watch it fail** (today it exits 0 and sends `"text": ""`).
- [ ] **Step 3: Implement.** For each named clip with `kind(c) == "tts"` whose `split_style(c["prompt"])[1]` is empty, print `err(f"clip {n}: nothing to say after the style in its prompt ({c['prompt']!r})")` and return 2.
- [ ] **Step 4: Run** `bash tools/clipgen/generate.test.sh`. Expected: all pass.
- [ ] **Step 5: Commit** `fix(P109): clipgen refuses a TTS prompt with empty spoken text`.

### Task 3: voiceeval report count, style colon, README note

**Files:**
- Modify: `tools/voiceeval/src/voices.ts` (add helper), `tools/voiceeval/src/voicesPage.ts:81` (use it), `tools/voiceeval/src/cloud.ts` `ttsParts`, `tools/voiceeval/README.md`
- Test: `tools/voiceeval/src/voices.test.ts`, `tools/voiceeval/src/tts.test.ts`

**Interfaces:**
- Produces: `export function phrasesPerVoice(jobs: { voice: string; phrase: string }[]): number` in `voices.ts`: the number of distinct phrases in the run.

- [ ] **Step 1: Write the failing tests**
  - `voices.test.ts`: `phrasesPerVoice(voiceJobs(new URLSearchParams("phrases=2")))` is `2`; with `phrases=99` it is `PHRASES.length`; with no params it is `PHRASES.length`.
  - `tts.test.ts`: `ttsParts("Hola", "Say calmly, in Spanish:")[0].speechMetadata.style` is `"Say calmly, in Spanish"`; `"Say calmly :  "` becomes `"Say calmly"`; `"clear and firm"` stays unchanged.
- [ ] **Step 2: Run** `npm --prefix web run test:voiceeval`. Expected: FAIL (`phrasesPerVoice` missing; the style keeps its ":").
- [ ] **Step 3: Implement.** Add `phrasesPerVoice`. `voicesPage.ts` uses `${phrasesPerVoice(jobs)} phrases per voice`. `ttsParts` sends `style.replace(/\s*:\s*$/, "")`.
- [ ] **Step 4: README.** Below the TTS voices paragraph of `tools/voiceeval/README.md`, add: "**Generate** makes only missing clips, so a rerun keeps clips made on the retired 3.1 TTS model. Delete `cases/audio/<id>.webm` to remake a clip on 3.8."
- [ ] **Step 5: Run** `npm --prefix web run test:voiceeval`. Expected: all pass, typecheck clean.
- [ ] **Step 6: Commit** `fix(P109): voices report counts the phrases run; style drops its trailing colon; README rerun note`.
