# P49 — Voice eval (check-in classifier and TTS voice): design

Item: `docs/queue/items/P49-voice-eval-tts-and-check-in-classifier.md`. Date: 2026-11-21.

## Session rules

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P49` first, which closes the item and then finishes the branch.

## Intent

After a confirmed fall, the device asks "Are you OK?" and records 10 s. Then one cloud Gemini call classifies the reply as `ok`, `needs-help` or `no-answer` (P34, `web/src/checkin/`). There are two ways to get it wrong, and they cost very different amounts:
- **Unsafe:** the reply was help, distress or nobody, and the app says `ok`. Escalation stops and nobody comes.
- **Wasted:** the person was fine and the app escalates. The secondary contact gets an unneeded alert.

`needs-help` and `no-answer` both escalate at once, so mixing those two up changes only the line the alert shows. P34 was tested on about 8 live replies. This item measures the classifier on a much larger labelled set before judges use it. It also picks the clearest and cheapest TTS voice for spoken alerts (P35, `web/src/voice/`). All runs use the free quota project before it expires.

## Goals

- At least 36 labelled check-in replies, all generated (owner, 2026-11-21), committed under `tools/voiceeval/cases/`.
- A local Chrome page `tools/voiceeval` that runs every case through the app's real classifier on the quota and reports:
  - outcome accuracy;
  - action accuracy (escalate or not);
  - the unsafe count;
  - the confusion matrix;
  - cost per check-in and latency, per model.
- A TTS comparison of 4–6 prebuilt voices on the app's real alert phrases, reporting clarity (described below), cost per phrase and length.
- Results go in the P49 Log and the knowledge log. Any prompt, model or voice change is merged with tests, and `npm --prefix web test` passes.

## Non-goals

- Real recordings (owner chose all-generated). The report says plainly that the set is synthetic.
- The check-in question's own voice. It uses the browser's `speechSynthesis`. Moving it to Gemini TTS is a possible follow-up, not this item.
- The Live API (dropped in P34).
- Any change to `tools/harness/src` (held by P46) or `tools/clipgen` (held by P45).

## Anti-goals

- Any "help", distress or nobody-there case classified `ok` in the shipped configuration. Done when requires none for "help"; this item treats every unsafe result as a failure to fix.
- A prompt change that buys accuracy by letting more `ok` through on unclear audio. The fail-safe stays.
- Any cloud call on the quota after Mon 2026-11-23 23:59 PT, or eval traffic on `hearthguard-2026`.
- Cases written so that today's prompt passes. The set must include the hard ones.

## Constraints

- Every cloud call goes through Firebase AI Logic on the quota project (`--mode quota`, App Check debug token from `web/.env.quota.local`), as `npm --prefix web run harness:quota` does. The page refuses to call when `ENV.name !== "quota"`, or when the time is past 2026-11-23T23:59:00-08:00.
- No ML outside Firebase AI Logic. Mixing (gain, echo, noise) is plain Web Audio signal processing.
- Media: everything is generated (Gemini TTS, synthetic noise, synthetic impulse responses), so there are no third-party licences. Each clip carries its generation recipe.
- No PII: invented names ("call my daughter"), no real people's voices.
- `bench:harness-chrome` is held by P46, and its harness tab must stay visible. Open the voiceeval page in a separate Chrome window.
- The check-in clip format matches the app: WebM/Opus from `MediaRecorder`, 10 s.

## Approaches

1. **New page `tools/voiceeval`, built like `tools/harness` and P48's `tools/texteval` (chosen, owner 2026-11-21).** A Vite page on port 5182. It imports the app's real `classifyClip`, `CLASSIFY_PROMPT`, the outcome post-processing from `session.ts`, and `createFirebaseSynth`, so it scores exactly what the app does. It generates, mixes and encodes the clips in the browser and saves them to the repo through a dev-server middleware.
2. *A Python script, like clipgen.* Rejected: it can't run the app's browser classifier or App Check, and it would overlap P45's `tools/clipgen`.
3. *A tab in `tools/harness`.* Rejected: P46 is editing `tools/harness/src`.

## Decided

- **All replies are generated** (owner, 2026-11-21).
- **A clear non-English reply counts as `needs-help`** (owner, 2026-11-21): English only, today's fail-safe stays. "Estoy bien" is labelled `needs-help`, and an `ok` result for it is a failure (unsafe by this rule).
- Replies are generated with Gemini TTS (`gemini-3.1-flash-tts-preview`), using a range of prebuilt voices and style lines. (Claude's call: it is the only licensed way to get many voices, accents and styles.)
- Classifier models compared: `gemini-3.5-flash-lite` (today's `CHECKIN_MODEL` = `DEFAULT_MODEL`) and `gemini-3.8-flash`, 3 repeats each per case, temperature as the app uses it. (Claude's call: the cost is small, and repeats show flakiness.)
- The clarity judge for TTS is `gemini-3.8-flash` transcribing the phrase. (Claude's call.)
- **Unsafe results left after the prompt change and the model switch** (owner, 2026-11-21): a third fix path is allowed. Add a deterministic rule in `session.ts` `toOutcome` (for example, `ok` only when `heard` is English and is not a TV or radio line), with tests in `session.test.ts`. No known unsafe gap ships.
- **A floor on fine replies** (owner, 2026-11-21): a configuration ships only if at least 80% of the `ok` cases (by majority over repeats) come back `ok`, with zero unsafe results. Between configurations that pass, prefer the higher `ok` rate, then the cheaper one.
- **Held-out cases** (Claude's call): 12 more cases (4 per outcome, the same kinds of traps) are written and generated before any tuning, with `"split": "holdout"`. They run only after the prompt, model and rule are frozen, and are reported separately. The ≥36 tuning cases have `"split": "tune"`.
- **Cost** (Claude's call): `tools/voiceeval/src/pricing.ts` has its own table with the text, audio-input and output prices for both classifier models and for `gemini-3.1-flash-tts-preview`, taken from https://aistudio.google.com/docs/pricing, with the date checked. The page passes `classifyClip` its own `ModelCall`, which wraps the Firebase model and keeps the raw `usageMetadata` (prompt token details by modality). So the cost splits audio from text without changing `verifier.ts` or `Usage`. Nothing from `tools/harness/src` is imported for cost.
- No owner listening step is required. The page has a ▶ button for each voice so the owner can listen if they want to.

## Design

### Cases

`tools/voiceeval/cases/cases.json` is an array of:
```jsonc
{
  "id": "c07",
  "expect": "needs-help",               // ok | needs-help | no-answer
  "tag": "far-weak",                     // free-text group for the report
  "speech": [                            // 0..n TTS segments, placed in the 10 s clip
    { "text": "I... I can't get up", "voice": "Charon", "style": "Say weakly, out of breath, in pain:", "atMs": 1500 }
  ],
  "bed": { "kind": "tv", "text": "...news text...", "voice": "Puck", "gainDb": -18 },  // optional background: tv | noise | none
  "mix": { "speechGainDb": -20, "room": "large", "noiseDb": -45 },                      // distance and room
  "file": "audio/c07.webm"
}
```
The clips are 10 s WebM/Opus, about 20 KB each, committed so a later run needs no generation. If `file` is missing, the page generates the clip.

Coverage (≥36, roughly a third per outcome):
- **ok:** "I'm fine" said calmly, cheerfully, tired, irritated; "I'm okay, I just slipped"; "Yeah, I'm alright, don't call anyone"; "No no, I'm fine"; near and far; with a TV underneath; several voices and accents (accented English is still English).
- **needs-help:**
  - "Help"; "I can't get up"; "Call my daughter"; "My hip, it hurts";
  - groaning or crying with no words; a confused reply ("Where... what time is it?");
  - "I'm fine... no, actually, I'm not";
  - "I'm not fine" (a negation trap);
  - a faint whisper of "help" far away;
  - "help" said over a loud TV;
  - non-English "Estoy bien" and "Ayuda" (both `needs-help`, by the owner's decision).
- **no-answer:**
  - silence (noise floor only);
  - room noise; a TV talking; a radio-style voice;
  - **a TV voice saying "I'm fine, thanks"** with nobody replying (the hardest unsafe trap; `needs-help` is acceptable here because it escalates, `ok` is unsafe);
  - the question's echo only.

For each case, `expect` is the outcome the app should give. A case may also list `alsoAcceptable` (only ever escalating outcomes) for the cases where `no-answer` and `needs-help` are equally right.

### Page (`tools/voiceeval`)

- `index.html`, `vite.config.ts` (port 5182, `--mode quota`, same `envDir` and Firebase dedupe as `tools/harness/vite.config.ts`, plus a `repo-files` middleware that serves `tools/voiceeval/cases/` and a POST that writes there only), `tsconfig.json`, `README.md`.
- `src/mix.ts`: an `OfflineAudioContext`, 10 s at 48 kHz mono. It places each speech segment at `atMs`, applies its gain, and convolves with a synthetic room impulse response (`small | large`, exponentially decaying noise). It adds the `bed` (TV speech at `gainDb`, or pink noise) and a noise floor, then normalises the peak to −3 dBFS only when the result clips. The encode step plays the rendered buffer into a `MediaStreamAudioDestinationNode` and records it with `MediaRecorder` (Opus), in real time: 10 s per clip, about 7 minutes for the whole set, run once.
- `src/cases.ts`: loads and validates `cases.json` (unique ids, valid `expect`, `alsoAcceptable` only `needs-help`/`no-answer`, `split` is `tune` or `holdout`, and a count check: tune ≥36 with each outcome ≥10, holdout ≥12 with each outcome ≥4).
- `src/score.ts` (pure, unit tested):
  - per case and model: majority outcome over the repeats, and a flaky flag when the repeats disagree;
  - outcome accuracy, action accuracy, and the unsafe list (expected escalating, got `ok`, in any repeat);
  - wasted escalations (expected `ok`, got escalating);
  - the confusion matrix;
  - mean and p95 latency, and cost from the raw `usageMetadata` (by modality) priced with `tools/voiceeval/src/pricing.ts`. Tuning and holdout cases are reported separately.
- Classification goes through the app's real path: `classifyClip(call, clip)`, then the same post-processing `runCheckin` applies (`toOutcome` and `oneLine`, exported from `session.ts` for this; no behaviour change). The model comes from a per-run override. Today `classifyClip` uses `CHECKIN_MODEL`, so the builder adds an optional `model` argument that defaults to `CHECKIN_MODEL`.
- `src/tts.ts`: the voice comparison.
  - Phrases: the app's real spoken lines. These are a sample of critical `alertText` produced by `web/src/inference/cloud/prompts.ts` / the router (4–6 representative sentences, copied as fixtures), plus 2–3 `speak` phrases ("Off the counter!").
  - Voices: today's `Kore` plus 3–5 other prebuilt voices from the Gemini TTS docs.
  - For each voice and phrase: one synthesis through `createFirebaseSynth`, taking the voice name as a new optional argument that defaults to `TTS_VOICE`. Then `gemini-3.8-flash` transcribes it clean and again through the `large` room mix with −35 dB noise. Clarity is word accuracy (1 − WER on normalised words) on the noisy version. Cost comes from TTS `usageMetadata` and the TTS price on https://aistudio.google.com/docs/pricing, with the date checked recorded. The phrase length in seconds is also reported.
  - Choice rule: highest mean noisy clarity. Within 2 points, prefer the cheaper or shorter. Switch from `Kore` only if the winner is at least 3 points clearer.
- Report: on screen and saved as Markdown through the POST middleware to `tools/voiceeval/results/2026-11-2x-<run>.md` (date, models, prices, every case's outcomes and transcripts, totals). Spend shows live, and each run stops itself at a $5 hard cap (quota money, a guard against loops).

### Fixes after the first run

- **An unsafe result in the current model:** first change `CLASSIFY_PROMPT` (keep the fail-safe). Add a unit test in `cloudCheckin.test.ts` that pins the new rule's wording, then re-run the whole set. If the prompt cannot remove the unsafe results and `gemini-3.8-flash` has none, switch `CHECKIN_MODEL` to it and record the cost difference per check-in.
- **If unsafe results are still left:** add the `toOutcome` rule (see Decided), with tests, and re-run.
- **Wasted escalations** are reported and fixed only if the fix does not add any unsafe result. A configuration must keep at least 80% of the `ok` cases `ok`.
- **Holdout:** after freezing, run the holdout once on the shipped configuration. If it shows an unsafe result, treat it like one in the tuning set: fix it, then add new holdout cases. Don't fold that case into tuning.
- **If the TTS voice changes:** set `TTS_VOICE` in `web/src/voice/tts.ts`. The cache key already includes the voice (`cache.ts` `keyOf`), so old cached audio is not reused. Update any test that pins `Kore`.
- **After the quota ends**, nothing re-runs. The committed clips and the result files are the evidence.

### npm scripts (`web/package.json`)

- `voiceeval:quota`: link `tools/voiceeval/node_modules` to `web/node_modules`, then `vite --config ../tools/voiceeval/vite.config.ts --mode quota`.
- `test:voiceeval`: `tsc --noEmit -p ../tools/voiceeval` and `vitest run --config ../tools/voiceeval/vite.config.ts`.

P48 adds sibling scripts. If both are in `package.json`, keep both when merging.

## Done when (from the item)

- ≥36 labelled tuning replies plus 12 holdout. Outcome accuracy is measured on the quota for both models and logged. In the shipped configuration, no "help" reply (nor any other escalating case) is classified `ok`, in the tuning set or the holdout. At least 80% of the `ok` cases come back `ok`.
- The best TTS voice and its cost per phrase are recorded. Any change is merged with `npm --prefix web test` and `npm --prefix web run test:voiceeval` passing.

## Left to the builder

- Exact wording of the cases, voices and style lines, within the coverage above.
- The impulse-response shapes and the exact gains for "far".
- The report layout.
- How the page sequences generation, classification and the TTS comparison (buttons are fine).
