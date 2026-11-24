# P53 Custom-rule eval beyond the home: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Score 6+ beyond-the-home custom rules on clips the Pi generates by itself on the quota, with sampled label review, and log a per-rule precision/recall table.

**Architecture:** A prompt generator writes P53 entries into `tools/clipgen/prompts.json` (round 1 and round 2 batches). A systemd user loop on the Pi runs `genbatch.sh` over those batches with its own gcloud login, stopping at Mon 09:00 PT or the disk floor and revoking at the cutoff. The review queue marks a stable 25% sample plus disagreement flags. `apply_review.py` admits P53 clips by a sample-or-trusted policy. The harness loads `clips/custom-rules.json` and plans custom visual questions and a separate custom audio call.

**Tech Stack:** Python 3 stdlib (clipgen, review server), bash + systemd user units (Pi), TypeScript + vitest (harness), ffmpeg.

**Spec:** `docs/superpowers/specs/2026-11-21-p53-custom-rule-eval-beyond-home-design.md`

## Global Constraints

- Session: already in the item's worktree, no new worktree; run `/pick done P53` before `superpowers:finishing-a-development-branch`; ask choices and approvals with `AskUserQuestion`.
- No app changes under `web/src`. No change to built-in planning/scoring output.
- Quota calls stop at **Mon 2026-11-23 09:00 PT** (P53 loop cutoff); the existing deadline guard (23:59 PT) stays.
- No Pi address, user, account or key in the repo (`REVIEW_HOST`, `REVIEW_USER`, `REVIEW_KEY` env vars only). Never a key file; the Pi uses gcloud config `hearthguard-quota` and revokes it at the cutoff.
- Prompts: no brands, logos, readable text, children, recognisable faces; realistic and unbranded (P45 style, shared `negativePrompt`).
- Formats: audio mono 6 s mp3; video H.264 long side ≤ 640, ≤ 8 s, no audio; stills JPEG.
- Scored set per custom rule: ≥ 10 positives and ≥ 15 negatives, at most 25 positives and 35 negatives; ≥ 6 rules.
- One kept clip per scene prompt (`source`) counts.

## Review Focus

1. A P45 `apply_review.py --write` run must not drop trusted P53 clips, and vice versa: one `apply()` handles both policies (Task 4 test).
2. The sample must stay stable as round-2 clips land, so a clip once sampled stays sampled (Task 3 test: adding entries never unsamples one).
3. The Pi loop must stop at the cutoff even mid-batch: `generate.py` itself refuses after `CLIPGEN_STOP_AT` (Task 1 test), not only the loop.
4. Rewriting `LICENSES.md` must keep both the P45 and the P53 sections (Task 4 test).
5. A custom rule id clashing with a built-in id, or a manifest label for an unknown custom id, is an error shown on the harness page, not a silent skip (Task 5 tests).

---

### Task 1: Stop-at and disk-floor guards in `generate.py`

**Files:**
- Modify: `tools/clipgen/generate.py` (next to `check_deadline`, called where `check_deadline(now())` is called)
- Test: `tools/clipgen/generate.test.sh` (add cases)

**Interfaces:**
- Produces: env `CLIPGEN_STOP_AT` (ISO 8601 with offset, e.g. `2026-11-23T09:00:00-08:00`): any quota request after it exits 3 with `stop time reached`. Env `CLIPGEN_MIN_FREE_GB` (float): before each request, if free space on the `.out` directory's filesystem (`shutil.disk_usage`) is below it, exit 4 with `disk floor reached`. Both unset means no check. `--i-know-its-billed` does not bypass them.

- [ ] **Step 1:** Add two cases to `generate.test.sh` with the fake curl: `CLIPGEN_STOP_AT` in the past → exit 3, stderr contains `stop time reached`, no curl call logged; `CLIPGEN_MIN_FREE_GB=1000000` → exit 4, `disk floor reached`, no curl call.
- [ ] **Step 2:** Run `bash tools/clipgen/generate.test.sh`; expect the two new cases FAIL.
- [ ] **Step 3:** Implement `check_stop(t: datetime) -> None` and `check_disk(path: Path) -> None` in `generate.py`; call both where `check_deadline` is called.
- [ ] **Step 4:** Run `bash tools/clipgen/generate.test.sh`; expect all PASS.
- [ ] **Step 5:** Commit `feat(P53): stop-at and disk-floor guards in clipgen`.

### Task 2: Rule file and P53 prompts

**Files:**
- Create: `tools/harness/clips/custom-rules.json`
- Create: `tools/clipgen/p53_prompts.py`, `tools/clipgen/test_p53_prompts.py`
- Modify: `tools/clipgen/prompts.json` (generated entries appended; existing entries untouched)

**Interfaces:**
- Produces: `custom-rules.json` = `{"rules": [{"id", "name", "modality", "detect"}]}` with ids `turtle-hatched`, `dangerous-waves`, `wildfire-smoke`, `animal-in-field`, `flooding`, `plants-wilting` (visual), `chainsaw-forest`, `frogs-calling` (audio). Detect texts are one user-style sentence each (spec table gist).
- Produces: `p53_prompts.py [--write]` rewrites every `prompts.json` entry whose name starts with `p53-` from a `RULES` table in the script and leaves the rest. Entry: `name` `p53-<rule>-<p|n><scene>-<mod>`, `kind` (`still` | `video` | `audio`), `batch` (`p53-still`, `p53-video`, `p53-audio` for round 1; `p53r2-still`, `p53r2-video`, `p53r2-audio` for round 2), `seed` (deterministic from the name), `room`, `prompt`, `labels: {<rule id>: true|false}`, `frames` for video `{startSec: 1, count: 4, spacingMs: 1500}`. `variants` stays 1.
- `RULES[rule] = {room, positives: [(kind, scene)], negatives: [(kind, scene)], mods: [modifier, ...]}`. A prompt is the camera boilerplate for its kind (fixed outdoor/field monitoring camera for visual, "recorded by the camera's own microphone; no music, no voices, no narration" for audio) + scene + modifier. Round 1 = mods 0-1, round 2 = mods 2+. Round 1 per rule: ≥ 7 positive scenes and ≥ 10 negative scenes, so 14/20 after two mods. Round 2: ≥ 4 more mods. Video only where motion matters (waves, hatchlings crawling, smoke drifting, flowing water, a moving animal); round 1 has at most ~100 video entries in total.

- [ ] **Step 1:** Write `test_p53_prompts.py` (unittest): `build_entries()` names are unique; every entry has exactly one label, whose id is in `custom-rules.json`; per rule, round 1 has ≥ 14 positives and ≥ 20 negatives and round 1 + round 2 has ≥ 34 distinct prompts; audio rules have only `audio` kind and visual rules none; round-1 video count ≤ 110; no prompt contains a word from a banned list (`logo`, `brand`, `text`, `sign`, `child`); running `merge(existing)` twice yields the same list and keeps non-`p53-` entries in order.
- [ ] **Step 2:** Run `python3 -m unittest tools/clipgen/test_p53_prompts.py`; expect FAIL (module missing).
- [ ] **Step 3:** Write `custom-rules.json`, then `p53_prompts.py` with `build_entries() -> list[dict]` and `merge(existing: list[dict]) -> list[dict]`.
- [ ] **Step 4:** Run the test; expect PASS. Run `python3 tools/clipgen/p53_prompts.py --write`, then `bash tools/clipgen/generate.test.sh` and `python3 tools/clipgen/generate.py --dry-run p53-turtle-hatched-p0-0` (prints a request, sends nothing).
- [ ] **Step 5:** Commit `feat(P53): custom rule file and generated prompts`.

### Task 3: Sample and flags in the review queue and page

**Files:**
- Modify: `tools/clipgen/build_generated.py` (`queue_entries`), `tools/clipgen/review/index.html` (filter)
- Test: `tools/clipgen/test_build_generated.py`

**Interfaces:**
- Produces: queue entries from batches starting `p53` carry `"p53": true` and `"sampled": bool`. `sampled(id) = int(sha256(id).hexdigest(), 16) % 4 == 0`, plus, per (rule, label) class, the 2 lowest-hash ids among **round-1** (`p53-*` batch) prompts.json entries of that class (a fixed set, computed from prompts.json, not from built files), so the sample never shrinks as clips land.
- Produces: `REVIEW/flags.json` (optional, `{"<clip id>": "disagreement"}`) read by `queue_entries`; a flagged entry gets `"flag": "disagreement"`.
- Page: a checkbox "P53: sample and flagged only" shows entries with `sampled` or `flag`.

- [ ] **Step 1:** Tests: the hash rule gives the same set on two calls; growing the prompt list never turns a sampled id unsampled; each (rule, label) class has ≥ 2 sampled; non-P53 entries have no `sampled` key; a `flags.json` id gets `flag`.
- [ ] **Step 2:** Run `python3 -m unittest tools/clipgen/test_build_generated.py`; expect the new tests FAIL.
- [ ] **Step 3:** Implement `sample_ids(prompts: list[dict]) -> set[str]` (names → harness ids as `harness_files` names them) in `build_generated.py`, use it in `queue_entries`; add the page filter.
- [ ] **Step 4:** Run it and `python3 -m unittest tools/clipgen/review/test_server.py`; expect PASS.
- [ ] **Step 5:** Commit `feat(P53): sampled and flagged clips in the review queue`.

### Task 4: P53 policy in `apply_review.py` and fetch

**Files:**
- Modify: `tools/clipgen/apply_review.py`, `tools/clipgen/review/sync.sh` (`fetch`)
- Test: `tools/clipgen/test_apply_review.py`

**Interfaces:**
- Consumes: queue fields `p53`, `sampled`, `flag` (Task 3).
- Produces: in `apply()`, a P53 entry is admitted when its current verdict is `keep` or it has no current verdict (trusted; spec: unreviewed sampled clips count as trusted at run time). `wrong` or `unusable` excludes it. P45 entries keep the keep-only rule. One per `source`. Per rule cap 25 positives / 35 negatives, filling in queue order with sampled-and-kept first. Report keys add `trusted`, `capped`. Licence rows for P53 go to a `## Generated (P53)` section; `licence_text(text, rows_p45, rows_p53)` rewrites both sections and keeps everything before the first.
- Produces: `apply_review.py --files` prints the harness-relative files of every admitted entry (no write). `sync.sh fetch` rsyncs those files instead of the keep-only list.

- [ ] **Step 1:** Tests: unreviewed P53 entry admitted, unreviewed P45 entry not; `wrong` P53 excluded; a second still variant of the same source counted as `spare`; cap drops the 26th positive (`capped`); licence text has both sections after two rewrites; `--files` lists exactly the admitted files.
- [ ] **Step 2:** Run `python3 -m unittest tools/clipgen/test_apply_review.py`; expect FAIL.
- [ ] **Step 3:** Implement in `apply_review.py`; change `fetch` in `sync.sh` to `python3 "$repo/tools/clipgen/apply_review.py" --files`.
- [ ] **Step 4:** Run the tests; expect PASS.
- [ ] **Step 5:** Commit `feat(P53): sample-or-trusted admission for P53 clips`.

### Task 5: Harness scores custom rules

**Files:**
- Create: `tools/harness/src/customRules.ts`, `tools/harness/src/customRules.test.ts`
- Modify: `tools/harness/src/plan.ts`, `tools/harness/src/plan.test.ts`, `tools/harness/src/main.ts`, `tools/harness/index.html` (max calls 1000), `tools/harness/README.md` ("Custom rules")

**Interfaces:**
- Produces: `parseCustomRules(json: unknown, builtinIds: string[]): { rules: CustomRule[]; errors: string[] }`. Errors: not `{rules: [...]}`, missing/duplicate id, id equal to a built-in, modality not visual|audio, empty detect or longer than `MAX_DETECT`. Defaults: `name` = id when absent, `sources: "all"`, `severity: "info"`, `actions: []`, `cooldownSec: 30`, `confirmInCloud: false`, `enabled: true`, `kind: "custom"`.
- Produces: `planJobs(clips, selected, repeats, custom: CustomRule[] = [])`. Custom visual label in `selected` → its own job `{callRuleIds: [id], score: {id: label}}`. Custom audio labels in `selected` → one extra audio job per clip with `callRuleIds` = selected custom audio ids and `score` = those labels. The built-in audio job is made only when the clip has a built-in audio label (unchanged behaviour).
- `main.ts`: fetch `tools/harness/clips/custom-rules.json`, show its errors with the manifest errors, `ruleById` includes custom rules, known ids for `validateManifest` = built-ins + custom, rule checkboxes list custom rules (unchecked) and a "custom rules" button that selects only them, threshold inputs use `thresholdFor(id)`, on-device `buildQuestions` gets selected built-in + custom visual rules.

- [ ] **Step 1:** Tests: `parseCustomRules` accepts the real `custom-rules.json`, rejects a built-in id clash and a duplicate; `planJobs` on the current manifest with no custom rules yields exactly the same jobs as before (compare against `planJobs(clips, selected, 1)` without the 4th arg); a clip labelled `turtle-hatched` gives one visual job; an audio clip with `chainsaw-forest` and `frogs-calling` labels gives one custom audio job with both ids and no built-in audio job; `validateManifest` rejects an unknown custom id.
- [ ] **Step 2:** Run `npm --prefix web run test:harness`; expect the new tests FAIL.
- [ ] **Step 3:** Implement `customRules.ts`, the `planJobs` change and `main.ts` wiring.
- [ ] **Step 4:** Run `npm --prefix web run test:harness`; expect PASS (tsc clean).
- [ ] **Step 5:** Commit `feat(P53): harness scores custom rules from clips/custom-rules.json`.

### Task 6: Autonomous Pi loop

**Files:**
- Create: `tools/clipgen/pi/autogen.sh`, `tools/clipgen/pi/hearthguard-autogen.service`, `tools/clipgen/pi/test_autogen.sh`
- Modify: `tools/clipgen/review/sync.sh` (new `auto` and `flags` commands), `tools/clipgen/README.md` ("Autonomous Pi run (P53)")

**Interfaces:**
- Consumes: Task 1 env guards; Task 2 batch names; `genbatch.sh`.
- Produces: `autogen.sh` (runs in `~/hearthguard-gen` on the Pi): exports `CLIPGEN_TOKEN_CMD="gcloud auth print-access-token --configuration hearthguard-quota"`, `CLIPGEN_STOP_AT=2026-11-23T09:00:00-08:00`, `CLIPGEN_MIN_FREE_GB=5`, `BUILD_CLIPS`, `REVIEW_DIR`; loops over `p53-still p53-audio p53-video p53r2-still p53r2-audio p53r2-video`, each via `genbatch.sh <batch> 3`, then repeats the list (retries what failed) until stop. Before each batch, and after it, checks the stop time and disk floor. On stop at the cutoff: `gcloud auth revoke --all --configuration hearthguard-quota` (revokes only that config's account), then `systemctl --user disable hearthguard-autogen`. On disk floor: stops without revoking and logs it. Overridable `AUTOGEN_NOW`, `AUTOGEN_GCLOUD`, `AUTOGEN_GENBATCH` for tests.
- `sync.sh auto`: rsyncs the code `gen` rsyncs plus `pi/autogen.sh` and the unit, `daemon-reload`, `enable --now`. `sync.sh auto-status` shows the unit state and the last 20 log lines. `sync.sh flags <file>` copies a flags.json to the Pi review dir and rebuilds the queue there.

- [ ] **Step 1:** `test_autogen.sh` with fakes: with `AUTOGEN_NOW` past the cutoff the fake gcloud records `auth revoke` and no genbatch call is made; with a fake disk floor reached no revoke happens; with time before the cutoff the fake genbatch is called with `p53-still` first.
- [ ] **Step 2:** Run it; expect FAIL.
- [ ] **Step 3:** Implement `autogen.sh`, the unit (`Restart=on-failure`, `WorkingDirectory=%h/hearthguard-gen`), and the `sync.sh` commands; document the owner's one-time login: `ssh` to the Pi, then `gcloud config configurations create hearthguard-quota --no-activate; gcloud auth login --no-launch-browser --configuration hearthguard-quota; gcloud config set project fbailogic26vrt-3058 --configuration hearthguard-quota`.
- [ ] **Step 4:** Run `bash tools/clipgen/pi/test_autogen.sh`; expect PASS.
- [ ] **Step 5:** Commit `feat(P53): autonomous generation loop for the Pi`.

### Task 7: Launch on the Pi (operations, with the owner)

- [ ] **Step 1:** Check the Pi: gcloud installed (install it if missing, user-space tarball), Python 3, ffmpeg, free disk. Push the review page (`sync.sh push`).
- [ ] **Step 2:** Owner runs the one-time login (Task 6 command) over SSH. Verify `gcloud auth print-access-token --configuration hearthguard-quota` works on the Pi.
- [ ] **Step 3:** Confirm the model ids are current (one `--dry-run`, then a single real still on the Pi). Then `sync.sh auto`; check `sync.sh auto-status` after the first batch lands; tell the owner the review page URL and the "P53: sample" filter.

### Task 8: Apply, floor test, cloud run, report (operations)

- [ ] **Step 1:** After round 1 lands (and again near the cutoff): `sync.sh fetch`, `python3 tools/clipgen/apply_review.py`, then `--write`. Drop from `custom-rules.json` any rule below 10/15 (Log note), keeping ≥ 6.
- [ ] **Step 2:** Add an active test in `tools/harness/src/manifest.test.ts`: every rule in `custom-rules.json` has ≥ 10 positives and ≥ 15 negatives in the manifest, and there are ≥ 6 rules. Run `npm --prefix web run test:harness`; expect PASS. Commit.
- [ ] **Step 3:** Cloud run on the quota (`npm --prefix web run harness:quota` in Chrome, "custom rules" selected, 1 repeat), before Mon 23:59 PT. Save the run JSON (Download) to `docs/evidence/` only if it holds no secrets; otherwise keep the table only.
- [ ] **Step 4:** Write disagreement ids to `flags.json`, `sync.sh flags`, owner reviews; relabel/drop per verdicts, re-apply, recompute the table from the same run's rows without dropped clips (top up from the reserve if a rule falls below 10/15 and time allows).
- [ ] **Step 5:** Optional, free: on-device run over the custom visual rules; add its column.
- [ ] **Step 6:** Paste the README-ready table (per rule TP/FP/FN/TN, precision, recall, n, model, prompt version, cost) and the label-check counts (generated, sampled, reviewed, kept/relabelled/dropped, disagreements and outcomes, sample error rate) into P53's Log via `/pick done P53`.
