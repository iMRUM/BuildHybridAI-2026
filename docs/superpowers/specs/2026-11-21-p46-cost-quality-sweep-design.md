# P46 — Cost/quality sweep round 2: design

Date: 2026-11-21. Queue item: `docs/queue/items/P46-cost-quality-sweep-round-2.md`.

Chain instructions (from `/pick --turbo`):

- You are already in this item's isolated worktree (`.worktrees/P46`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P46` first, which closes the item and then finishes the branch.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## 1. Intent and why

P32 compared only model and prompt version. The settings that set the price of a cloud call (frames, JPEG size, audio length, thinking level, model per rule, cheap-then-better handoff) were never measured, and the biggest remaining error (microwave beeps and a kettle whistle called a smoke alarm on every repeat, in every config) is untouched. The Sprint 2 quota project `fbailogic26vrt-3058` makes calls free until **Mon 2026-11-23 23:59 PT**. P46 uses that window to find the config with the best accuracy at the lowest price for the judged app, and turns the numbers into the accuracy report the README and Devpost text cite (spec §10.5).

Owner's calls (2026-11-21):

- **Even split** of quota time between price settings and accuracy fixes.
- A **sweep mode** in the harness, not one manual run per config.
- Score and report **both columns**: "cloud alone" and "app" (the cloud verdict after the app's on-device beep-pattern gate for smoke-alarm). Accuracy time goes where the *app* column is weak; since the gate likely blocks microwave/kettle, that means call-for-help, glass-breaking and baby-crying recall more than smoke-alarm wording.
- **Cost tolerance:** the sweep may keep a change that costs up to **2x per call** if it gains at least one more correct clip on some rule without losing a correct clip on any rule. Anything pricier is recorded but not carried forward without asking the owner.

## 2. What we know going in

- Live capture (what the sweep must imitate):
  - Visual: up to 5 JPEGs (`recentFramesMax` 5), long side 640 px, quality 0.8 (`web/src/triggers/defaults.ts`, `videoSampler.ts`). The router sends the last frames of the ring (`MAX_FRAMES` 5 in `verifier.ts`).
  - Audio: a 5 s clip (`clipBeforeMs` 4000 + `clipAfterMs` 1000) of **16 kHz mono WAV** from `pcmRing.ts`; `durationMs` 5000 (`router/audio.ts`).
- The harness today sends the original audio files: MP3, 44.1 kHz, 5–11 s. That does not match the app; this item fixes it first (§5.1).
- Gemini bills audio per second (~32 tokens/s) regardless of sample rate or channels, so sample rate and mono are **not** sweep axes; only clip length is.
- `firebase` 13.4 (`@firebase/ai`) exposes `thinkingLevel` / `thinkingBudget` but **no media-resolution setting**. Image cost can only move through JPEG size and frame count; the real effect on tokens is measured, not assumed.
- Rough price today (estimate, real counts come from the first run): ~$0.001 per audio call, ~$0.002 per visual call on `gemini-3.5-flash-lite`. Output and thinking tokens ($2.50/M) are likely a large share. `thoughtsTokenCount` is already counted as output.
- The app already gates smoke-alarm: `web/src/inference/router/audio.ts` holds a cloud smoke-alarm match for `ALARM_HOLD_MS` and drops it ("no alarm pattern") unless the trigger engine found a T3/T4 beep pattern. The `defaults.ts` tuning note says `kettle-whistle` and `microwave-beeps` give no pattern. So P32's smoke-alarm precision is the cloud model's alone, not the app's.
- The manifest has 59 clips (31 visual, 28 audio); most rules have 4–5 positives, so one clip is 20–25% recall. A full repeat is ~60 calls: wall-clock time, not call count, limits the sweep.
- Current live config: `gemini-3.5-flash-lite`, prompt v5, thinking `MINIMAL` (flash-lite) / `LOW` (3.8-flash).

## 3. Goals, non-goals, anti-goals

Goals:

- The harness reports **$ per call and $ per correct verdict** from real token counts, next to precision, recall, p50 latency, for every run.
- A sweep mode runs a list of configs back to back on one clip set and prints one comparison table.
- A table of the best price/accuracy trade-offs in the item Log and the knowledge log.
- The owner accepts one config; if it differs from live, code defaults, `remoteconfig.template.json` and live Remote Config are updated (with the owner's OK) and checked on the hosted app.
- `docs/evidence/accuracy.md`: precision and recall per rule, on-device vs cloud, cost per call.

Non-goals:

- No new rules, no router redesign. A cascade or a model per rule ships only if the numbers earn it and the owner accepts it (§6).
- No changes to trigger thresholds (P47 owns the beep pre-filter in `web/src/triggers`).
- No new eval clips (P45 owns them; P46 uses whatever is in master).

Anti-goals (failure even if it "works"):

- Any call on the quota project after Mon 2026-11-23 23:59 PT. The sweep runner refuses to start a config after that time when the Vite mode is `quota`.
- Changing live Remote Config on `hearthguard-2026` without the owner's OK.
- Numbers in `accuracy.md` that the app does not reproduce (harness media not matching live capture; reference clips leaking into the eval set).
- Editing an old prompt version (prompts are append-only so old Logs stay reproducible).

## 4. Approaches

- **A. Sweep mode in the harness (chosen by the owner).** A list of configs runs back to back, unattended apart from keeping the window visible; one comparison table and a saved JSON per run. Most code up front, by far the most configs in the time left.
- B. Settings as fields, one manual run per config. Least code, but 10–30 min of tending per run; far fewer configs fit.
- Dropped: a headless script calling the Gemini REST API. It is not the Firebase AI Logic path the app ships, skips App Check, and would not count as evidence.

## 5. Design

### 5.1 Harness fidelity (first, before any sweep run)

- Audio is sent as the app sends it: decode the clip, mix to mono, resample to 16 kHz, run the app's real trigger engine (`web/src/triggers`, imported read-only, as `realClips.test.ts` does) over the PCM, and take the app's window `[at − clipBeforeMs, at + clipAfterMs]` (4 s + 1 s) around the first trigger, clamped to the clip. Encode as WAV with the app's writer (`pcmRing.ts`). `durationMs` is the window length. (My call, from the builder check: this keeps the harness from showing the model more of the event than the app does.)
- The same engine pass records the clip's beep pattern (T3/T4 or none). The **app column** for smoke-alarm = cloud match AND a pattern; every other rule's app column equals its cloud column.
- A clip where the engine fires no trigger: the app would never call the cloud. It is scored in the app column as "no" (a miss for a positive), and in the cloud column the window falls back to the loudest onset (start of the loudest 1 s minus 4 s, clamped). The report lists these clips.
- "Audio length 3 s" in the sweep means `clipBeforeMs` 2000 (the 1 s after stays).
- Frames already match (640 px, 0.8). Frame count and JPEG long side become config fields (§5.2) with the live values as defaults.

### 5.2 Config and sweep runner

A **run config** has: `model`, `promptVersion`, `thinking` (`minimal` | `low` | `off` | `auto` = today's `thinkingLevelFor`), `frames` (1–5, the last N of the clip's spec), `jpegMaxSide` (px), `jpegQuality`, `audioSec`, `rules`, `repeats`.

- The verifier gets an optional thinking override (`ModelCall` / `firebaseModelCall` take it; default behaviour unchanged for the app).
- The sweep page section takes a JSON list of configs (or a preset button per phase, §5.4), shows the planned call count and the quota deadline, then runs each config in order using the existing run loop. Each finished config is saved to `localStorage` and offered as a JSON download; a crash or reload keeps finished configs.
- One clip set per sweep: the manifest as loaded at the start. Every config in a sweep sees the same clips.

### 5.3 Metrics

- Per rule and per config, in both columns (cloud alone, app): TP/FP/FN/TN, precision, recall, errors, p50/p95 (existing), plus **input tokens, output tokens (incl. thinking), $ per call, $ per correct verdict** (total $ / (TP+TN)).
- Audio calls cover several rules; their cost is counted once per call and split evenly across the rules for per-rule $ (builder's call).
- The comparison table has one row per config: macro precision, macro recall, worst-rule recall, $ per call (visual, audio), $ per correct verdict, p50. Copy as markdown.
- Prices stay in `pricing.ts`; re-check them on the AI Studio pricing page before the final table and update the checked date.

### 5.4 Sweep order (even split)

Coordinate search: change one setting at a time from the current best, keep a change if (a) it is not more expensive and loses no correct clip on any rule (app column), or (b) it costs at most 2x per call and gains at least one correct clip on some rule while losing none. Repeats are averaged per clip (a clip counts as correct when most repeats are). Anything else is recorded, not carried forward.

1. **Baseline** (Sat 2026-11-21 night): live config with the fidelity fix, 3 repeats, all scorable rules. Gives real token counts.
2. **Price settings** (Sat night / Sun morning), each with 2 repeats unless the difference is within one clip:
   - thinking: `minimal` vs `off` vs `low` (flash-lite);
   - frames: 1, 3, 5;
   - JPEG long side: 384, 640, 960;
   - audio length: 3 s vs 5 s (6 s if the clip allows).
3. **Accuracy fixes** (Sun):
   - **Prompt v6**: the audio schema gains a `source` field per call ("what is making this sound", filled before the verdicts), and the prompt asks for it first. The visual prompt is unchanged. Appended as a new version; v5 untouched.
   - **Example sounds** (measurement only, my call): a harness-only variant that attaches 2–3 short reference clips (e.g. a shout for help, a glass smash, a baby crying; chosen for the app column's weakest rules) before the clip to judge. Not added to `CLOUD_PROMPTS` and not shippable in P46; if it clearly wins, it becomes a new queue item (bundled clips plus a verifier change). Reference clips are separate files, never in `manifest.json`, CC0 or generated, listed in `LICENSES.md`. Their cost is measured (they add audio seconds to every call).
   - **Model per rule** and **cheap first, better model on doubt**: worked out offline from the per-call results already saved: replay flash-lite's results, and where flash-lite's confidence is in a "doubt band" (e.g. 0.3–0.8, swept offline), use `gemini-3.8-flash`'s result for the same clip and repeat. Cost = flash-lite cost + 3.8-flash cost for the handed-off share. Needs one 3.8-flash run with the winning prompt; no other extra calls.
4. **Final** (Sun 2026-11-22 night): best config, 3 repeats, on the clips in master. Re-run Mon if P45 lands first. Plus one on-device run (harness Where: on-device) for the visual rules for `accuracy.md`.

If time runs short, drop in this order: JPEG 960, thinking `low`, example sounds.

### 5.5 Shipping a config

- The recommendation goes to the owner as a table with the live config as the first row.
- Settings Remote Config already has (`cloud_model_name`, `cloud_prompt_version`) ship through Remote Config after a hosting deploy that contains any new prompt version.
- A frame count, JPEG size or audio length change is a code default in `web/src/triggers/defaults.ts` (not Remote Config, as these are capture settings). P47 owns `web/src/triggers` and runs in parallel, so P46 does **not** edit it on this branch: the change is made after P47 merges (or as a new queue item if P46 closes first), and shipped by hosting deploy.
- A thinking change ships in `thinkingLevelFor`.
- A cascade or model per rule ships only if it beats the single-model config clearly and the owner accepts it; it would be a small change in the router's cloud call (call flash-lite, on doubt call the second model) behind a Remote Config key `cloud_handoff_model` (empty = off). If the owner declines, it stays a result in `accuracy.md`.
- Check on the hosted app: the bundle contains the change, and the harness pointed at `hearthguard-2026` reads the new Remote Config.

### 5.6 Accuracy report

`docs/evidence/accuracy.md`: date, clip counts per rule, the final config, and a table per rule: on-device precision/recall (visual rules only; Nano cannot take audio), cloud-alone precision/recall, app precision/recall (with the beep-pattern gate), $ per call, p50 latency. A short "how measured" section (harness, repeats, quota project, what the clips are: CC0 plus generated, how labelled). A short list of known misses. Rules with too few clips say "n too small" instead of a percentage.

## 6. Constraints

- Every call goes through Firebase AI Logic with App Check (harness in Vite mode `quota`, debug token from the gitignored `web/.env.quota.local`).
- Quota cutoff: Mon 2026-11-23 23:59 PT, enforced by the sweep runner in `quota` mode.
- The harness window stays visible while it runs; other sessions must not cover it (bench `bench:harness-chrome`).
- Prompts append-only. No secrets in the repo.
- `npm --prefix web test` and `npm --prefix web run test:harness` pass.

## 7. Left to the builder

- Exact UI of the sweep section; preset contents within §5.4.
- The audio window algorithm details, as long as it imitates a trigger-centred 5 s clip.
- Doubt-band bounds for the offline cascade.
- How the reference clips for example sounds are produced (generated or CC0).
