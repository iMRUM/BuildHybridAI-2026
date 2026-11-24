# Cloud verifier harness (`tools/harness`)

A local Chrome page that replays labelled clips through the real cloud verifier (`web/src/inference/cloud`) and prints precision and recall per rule. Design: `docs/superpowers/specs/2026-11-18-p06-cloud-verifier-and-audio-rules-design.md` §5.2.

## Run

```bash
npm --prefix web run harness          # http://localhost:5180
npm --prefix web run test:harness     # type check + unit tests (no live calls)
```

- The page uses `web/src/firebase/app.ts`, so App Check works as in dev (see `docs/firebase.md`, "App Check debug tokens"). Calls only succeed with a registered debug token.
- In a worktree, set `HARNESS_ENV_DIR=<main checkout>/web` to reuse that checkout's gitignored `.env.local`.
- The npm scripts link `tools/harness/node_modules` → `web/node_modules`, which gives one Firebase SDK copy. The link is gitignored.

## Use

1. **Preview frames** checks frame extraction for free.
2. Choose the model, the prompt version, the rules, repeats and thresholds.
3. **Dry run** shows the call count, the estimated cost and P06's running spend. **Run** stays disabled until the dry run fits the budget.
4. **Run** makes the calls one at a time and stops before any call that would cross the cap.
5. **Copy as markdown** produces the table for the item Log. **Download JSON** saves the raw run.

The page also exposes `window.__harness` (config, clips, `lastRun`) for automation.

## Sweep mode (P46)

Runs a list of configs back to back and prints one comparison table. Design: `docs/superpowers/specs/2026-11-21-p46-cost-quality-sweep-design.md`.

- Each entry in the **Sweep** JSON overrides the live config (`LIVE_CONFIG` in `src/sweep.ts`): `model`, `promptVersion`, `thinking` (`auto` | `minimal` | `low` | `off`), `frames` (last N of each clip), `jpegMaxSide`, `jpegQuality`, `audioBeforeMs` / `audioAfterMs` (audio before / after the trigger; live: 2000 / 3000, the app's `clipBeforeMs` / `clipAfterMs`), `references`, `rules`, `repeats`, and a unique `label`. The preset buttons fill in spec §5.4's batches.
- Audio is sent as the app records it: 16 kHz mono WAV, the app's `TriggerEngine` run over a room-tone warm-up plus the clip, window `[trigger − audioBeforeMs, trigger + audioAfterMs]` (`src/audioWindow.ts`).
- Two columns: **cloud alone**, and **app**: an audio clip that raises no trigger is a "no" for built-in rules (the app never calls the cloud), and a cloud smoke-alarm match needs the T3/T4 beep pattern (as `router/audio.ts`). Custom audio rules are still scored on an untriggered clip, on the 5 s window around its loudest second: the mic's heartbeat (P77, every 10 min) asks them with the loudest 5 s of its last 12 s. That assumes the sound is going on when the heartbeat comes, so for steady ambient sound (birdsong, a stream) the app column holds; for short or intermittent sound it is an upper bound.
- Cost: real token counts; an audio call's cost and tokens are split evenly over its rules. The table shows $ per visual call, $ per audio call and $ per correct verdict (app column).
- **vs base** applies the owner's keep rule against the first saved record, on the (rule, clip) pairs both scored: `keep`, `ask` (gain with a loss, or a gain over 2x cost), `drop`, or `n/a` (nothing shared).
- Finished configs are saved in `localStorage` (`hearthguard.p46.sweep`) and survive a reload; **Download sweep JSON** keeps them for the item Log. A stopped config is saved as "(partial)".
- In `quota` mode the runner refuses every call after Sun 2026-11-22 23:59 PT (Mon 00:00 PT) (`QUOTA_ENDS_MS`).

## On-device mode

Set **Where** to *on-device* to run the visual rules through Gemini Nano in this Chrome instead of the cloud. There is no dry run and no budget gate (nothing is spent); the page shows "Nano unavailable" if Nano is not ready. All selected visual rules go in one batched prompt per frame (the hub's real prompt, `DEVICE_PROMPT_VERSION`). A clip matches a rule when any frame does. Extra rows: **presence** (person-present per frame vs `unattended`) and **fire-on-stove+** (how often the fire question also matches `stove-left-on` clips). The raw run is in `window.__harness.lastDeviceRun`.

## Boxes (P72)

`http://localhost:5180/boxes.html` runs the live confirm prompt with boxes on (`verifyVisual(input, { boxes: true })`) on `tree-fire-full` and `gen-fire-attended`: one billed call per clip, outside the P06 budget counter. It draws each clip's newest frame with its boxes (rule boxes red, people blue), prints the checks (`src/boxes.ts`: a matched rule has a box, every box is in the frame and has area), and saves the picture to `docs/evidence/p72/<clip>.png` through the dev server. Results are in `window.__boxes`. Nano is not tried: its boxes were off target in the 2026-11-23 spike, so the hub draws cloud boxes only.

## Budget

The owner capped all of P06's live calls at **$1.50** (2026-11-18). The running total is kept in this browser's `localStorage` (`hearthguard.p06.spentUsd`), using the real token counts from each reply. Prices are in `src/pricing.ts`, with the date they were checked. Ask the owner before any run that would go past the cap.

## Clips

- `clips/manifest.json` lists each clip with `labels` (rule id → expected match), `room` and `unattended`. A video also has `frames {startSec, count (1–5), spacingMs}`.
- The two fire rules share one question, so a fire clip is labelled with the one whose condition it shows.
- Every file must be listed in `clips/LICENSES.md`. Only CC0, public-domain or generated media are allowed.
- To add or rebuild the extras, edit `clips/build.sh`, then run `bash tools/harness/clips/build.sh`.
- A rule with fewer than 3 positives or 3 negatives is shown as "n too small". Person-fallen and fire-attended need the owner's P04 footage.

## Custom rules (P53)

- `clips/custom-rules.json` lists custom rules the harness scores: `{"rules": [{id, name, modality, detect}]}`, the same shape as a user's custom rule. Ids must not clash with built-ins; errors show with the manifest errors.
- Clips label them by id like any rule. A custom visual rule is asked as its own question (cloud), and joins the on-device questions in on-device mode. Custom audio rules are asked together in one call of their own, apart from the built-in audio call, so built-in prompts and scores do not change.
- Custom rules are listed after the built-ins, unchecked; "Custom rules only" selects just them. They use the default threshold.
- Sweep entries take `customAudioWith`: `"own"` (default, as above) or `"builtin"`, which asks the custom audio rules inside the built-in audio call, as the app does (P69). Each clip is still scored only on its labelled rules. The **P69** preset is the P69 sweep.
- P53's generated beyond-the-home set (beach, field, forest, greenhouse) uses them; see `tools/clipgen/README.md` "Autonomous Pi run (P53)".
