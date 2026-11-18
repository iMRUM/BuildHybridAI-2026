# P06: Cloud verifier and audio rules (design)

Queue item: `docs/queue/items/P06-cloud-verifier-and-audio-rules.md`.
Project design: `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2, §5.3, §7, §9.

**Chain instructions (carry into the plan):**
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P06` first, which closes the item and then finishes the branch.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## 1. Intent and why

This is the cloud half of Hearthguard's hybrid design. Three things send work to the cloud:

- the on-device check (P08) flags a `confirmInCloud` visual candidate, such as fire or a fallen person;
- an audio trigger fires, since every audio rule is cloud-only;
- an alert needs one plain sentence for the caregiver.

A cloud "no" downgrades or cancels the event. That avoided false alarm is part of the story we show the judges.

The item comes early so the prompt tuning can run in the Sprint 2 quota window (about 2026-11-19 to 11-22). That requires a replay harness that scores the prompts against labelled clips, and the prompts and model must be switchable without a redeploy.

## 2. Goals, non-goals, anti-goals

**Goals (Done when):**
1. A cloud verifier module in `web/src/inference/cloud/`:
   - It confirms or rejects a visual candidate from 3–5 frames.
   - It classifies a ~5 s audio clip against the active audio rules. Baby crying and smoke alarm are required; glass breaking, call for help and custom audio rules work through the same path.
   - Each result has a verdict, a confidence and a one-sentence alert text.
2. A replay harness in `tools/harness`. It runs the verifier over labelled clips and prints precision and recall per rule. The results go into the item Log.
3. The model name and the cloud prompt version are read from Remote Config.

**Non-goals:**
- Writing events or verdicts to Firestore. P08 calls `recordCloudVerdict`; the verifier stays pure, so the harness can use it unchanged.
- Capturing frames or audio from live sources (P07), and routing or queueing (P08).
- Uploading snapshots or clips to Storage.
- The "cloud vision mode" fallback for when Nano is missing (P08). The verifier is reusable for it.
- Deploying Remote Config or anything hosted. This item has no `hosted:firebase`.

**Anti-goals (failure even if it works):**
- A critical alert silently lost because the cloud call failed. Errors must surface as a typed "unavailable" result, never as a "no".
- Running out the $5 prepaid credit through tuning runs.
- A second copy of the Firebase SDK in the harness. Two SDK copies break App Check and the app registry.
- Media in the repo without a licence entry.

## 3. Constraints

- Calls go through Firebase AI Logic only (`firebase/ai`, `GoogleAIBackend`, `InferenceMode.ONLY_IN_CLOUD`), with App Check (`useLimitedUseAppCheckTokens: true` as in P01). Use `getAI(app, …)` from `web/src/firebase/app.ts`.
- The billing account is Blaze Prepay with $5 of credit. Calls return HTTP 429 at $0, so check the balance before a big harness run.
- **The owner set P06's budget (2026-11-18): at most $1.50 for all of P06's live calls.** That covers roughly 3–4 tuning rounds on flash-lite and one full comparison run on `gemini-3.8-flash`, and leaves $3.50 for P08, the demo and the recording.
  - The Sprint 2 quota account is not approved or not known, so plan on the prepay credit only.
  - Before each live run, the harness dry run shows the estimated cost of that run and the running total for P06. The total is logged in the item Log after each run.
  - Stop and ask the owner before any run that would push the total past $1.50.
- A request is limited to 20 MB, and only 1 audio file is allowed per request. The supported audio types include `audio/webm`, `audio/mp3`, `audio/mpeg`, `audio/wav` and `audio/ogg`. Chrome's `MediaRecorder` produces `audio/webm;codecs=opus`, which can be sent as-is with `mimeType: "audio/webm"`.
- English only. No secrets in the repo; the App Check debug token stays in the env or a gitignored file.
- P02 prompt lessons:
  - say "any open flame, including a candle";
  - define `confidence` as P(match), not certainty in the answer;
  - notes make good alert text.

## 4. Approaches

**Harness: where it runs** (the owner chose A):
- **A. A local page in Chrome (chosen).** It uses the real App Check debug-token flow and imports the verifier module unchanged. You open the page and click Run, then copy the markdown table it produces.
- B. A Node CLI. App Check in Node needs tokens minted by a service account, which puts a credential beside the repo. Calling Gemini directly with an API key would bypass AI Logic, so we would be scoring a copy of the logic, not the real thing. Rejected.

**Visual input: frames or a clip** (builder's call, accepted by the owner):
- **3–5 JPEG frames (chosen).** The ring buffer and on-device check already hold frames (P07/P08), so nothing new needs encoding. It costs few tokens. Frame order and timing go in the prompt.
- A short video clip. It needs in-browser video encoding, and its larger payload costs more. The only gain is motion, and 3–5 timed frames show it well enough for flames, smoke and a fall. Rejected.

**Audio: one call per rule, or one call per clip** (builder's call):
- **One call per clip, covering every active audio rule on that mic (chosen).** This mirrors the on-device batching and saves cost.
- One call per rule. It is simpler to tune, but it costs N times as much. Rejected.

**Model:** Remote Config `cloud_model_name` decides. The fallback in code is `gemini-3.5-flash-lite`, the spec default and the cheapest. Remote Config currently holds `gemini-3.8-flash` (from P01). The harness runs both, and the Log records which model the item recommends and why. Changing the deployed template is left to the next `hosted:firebase` item, or to the owner, because `firebase deploy --only remoteconfig` overwrites edits made in the console.

## 5. Design

### 5.1 Module layout: `web/src/inference/cloud/`

- `config.ts` loads the cloud config from Remote Config:
  - `cloud_model_name` (string, fallback `gemini-3.5-flash-lite`);
  - `cloud_prompt_version` (number, fallback = the latest version in code).

  It calls `fetchAndActivate` once and falls back silently when the fetch fails. An unknown prompt version falls back to the latest one and logs a warning. It exposes `loadCloudConfig(app)` → `{ modelName, promptVersion, source: "remote" | "default" }`.
- `prompts.ts` is a registry: `CLOUD_PROMPTS: Record<number, { visual(...): string; audio(...): string }>`.
  - Version 1 is the first draft. Each tuning round that changes wording adds a new version and never edits an old one, so the Log's numbers stay reproducible.
  - The prompts use each rule's `detect` text. For the fire group, the prompt gets the rule's `condition` and whether the room is unattended, so it can write the right alert text.
  - Fire wording follows P02's candle lesson. Fallen-person wording asks about the whole sequence of frames (lying still versus bending down).
  - *(Builder's call.)* `cloud_prompt_version` is one number for all cloud prompts. It is separate from each `BuiltinRule.promptVersion`, which stays the version of the on-device prompt. The planned `builtin_prompts` key (P08) also stays on-device only. Every `CloudResult` and harness run records its cloud prompt version, so results trace back to the exact wording. P16 adds its rules to the next cloud prompt version.
- `schema.ts` defines the response schemas (`Schema` from `firebase/ai`, `responseMimeType: "application/json"`) and a strict parser. The parser accepts only a well-formed reply, clamps `confidence` to 0..1 and trims text. Anything else is `invalid_response`.
- `verifier.ts` exposes `createCloudVerifier({ ai, config, timeoutMs = 15000 })` with:
  - `verifyVisual(input)`. The input is `{ rule, frames: Frame[] (1–5; 3–5 expected), device: DeviceVerdict | null, room, sourceName, unattended: boolean | null }`, where `Frame = { mimeType: "image/jpeg" | "image/png", data: base64, atMs }`. It returns `CloudResult`.
  - `classifyAudio(input)`. The input is `{ rules: Rule[] (audio, 1..N), clip: { mimeType, data: base64, durationMs }, room, sourceName }`. It returns `CloudResult[]`, one per rule in input order. A rule missing from the reply counts as `invalid_response` for that rule only.
  - `CloudResult` is either
    - `{ ok: true, ruleId, match, confidence, alertText, note, latencyMs, model, promptVersion }`, or
    - `{ ok: false, ruleId, reason: "unavailable" | "quota" | "timeout" | "invalid_response", message, latencyMs, model, promptVersion }`.
    HTTP 429 maps to `quota`. App Check and network failures map to `unavailable`.
  - It never throws for model or network problems.
- `decide.ts` maps a result to the event outcome:
  - `decide(result, threshold)` returns `confirmed` when `match && confidence >= threshold`, `dismissed` when the model answered and that is not true, and `undecided` when `ok: false`.
  - `toCloudVerdict(result)` returns the `CloudVerdict` that P05's `recordCloudVerdict` takes.
  - Thresholds are per rule (`CLOUD_THRESHOLDS`, default 0.5) and are tuned with the harness.
  - The comment and README tell P08 what to do with `undecided`: keep the device-only outcome for critical rules (fail open) and log the reason.
- `index.ts` re-exports the module's public pieces.

The model is built per call from `getGenerativeModel(ai, { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams: { model, generationConfig: { responseMimeType, responseSchema, temperature: 0 } } })`. The builder confirms the exact option shape against the current SDK typings. Building the model per call lets the harness switch models on the fly.

**Alert text.** It comes in the same reply, as `alertText`: one sentence of at most 140 characters, naming the room and what was seen or heard, plus "and no one is in the room" when `unattended === true`. When `match` is false, `alertText` is empty and `note` says why ("steam from a kettle, no flame").

### 5.2 Harness: `tools/harness/`

- **How it runs.** A Vite page served with web's dependencies, so there is one SDK copy: `npm --prefix web run harness`, a script that runs `vite --config ../tools/harness/vite.config.ts`. The config sets `root` to `tools/harness`, aliases to `web/src`, and uses `resolve.dedupe: ["firebase"]`. The builder may choose a different wiring if it keeps a single SDK copy. It reuses `web/src/firebase/app.ts`, so App Check and the debug token work as in dev. AI Logic calls do not go through the emulators.
- **Who runs it.** *(Builder's call.)* The agent drives the page in the owner's Chrome through the Chrome tools, so tuning is a self-run loop: write a prompt version, run it, read the table, then revise. The App Check debug token from P01 (`docs/firebase.md`) is reused. If the harness origin needs a new token, registering it is the plan's first live step.
- **Manifest.** `tools/harness/clips/manifest.json` lists the clips. Each entry:
  - `{ id, file, modality: "visual" | "audio", labels: { [ruleId]: boolean }, room, unattended?, frames?: { startSec, count, spacingMs } }`;
  - `file` is relative to the repo root;
  - a video entry has `frames` (extracted in the browser with `<video>` and canvas, resized so the long side is 640 px, JPEG quality 0.8);
  - an image entry repeats as 1 frame;
  - an audio entry sends its file bytes with the right MIME type and is trimmed or used as-is when it is ≤ ~10 s.
- **Labels.** A clip is scored only for the rules it lists. Visual clips are scored per fire question (`unattended-fire` / `fire-attended` share the fire prompt, and the label holds for whichever condition the clip states) and for `person-fallen`.
- **Controls:**
  - choose the model (Remote Config value, the fallback, or free text);
  - choose the prompt version;
  - choose the rule subset, repeats, and the thresholds;
  - **Dry run** shows the call count and an estimated cost (from a per-call token estimate × the published price per model, kept in `tools/harness/pricing.ts` with the date it was checked) before anything is spent;
  - a hard **max calls** cap (default 60).
- **Output:**
  - a per-rule table with TP, FP, FN, TN, precision, recall, median and p95 latency, invalid replies and errors;
  - a per-clip list with the verdict, confidence, alert text and note;
  - **Copy as markdown** for the item Log, and **Download JSON** for the raw run (both include the model, prompt version, date and thresholds).
  - The metric functions are pure and unit-tested.
- **Clips:**
  - P04's `fire-unattended.mp4`, `baby-crying.mp3` and `smoke-alarm.mp3` are brought in with `git checkout <P04 branch> -- <files>`. They are the same blobs at the same paths, so P04's merge later is a clean no-op. P04's `LICENSES.md` stays on its branch; attribution for these three goes in `tools/harness/clips/LICENSES.md` until P04 lands.
  - The extras live in `tools/harness/clips/`, each listed in `tools/harness/clips/LICENSES.md`: CC0, public-domain or ffmpeg-generated media only, no logos, each file under ~2 MB, and under ~25 MB in total.
  - Minimum set:
    - fire: 2–3 extra positives, including a candle; 4+ negatives, including hard ones like steam or a kettle, an orange lamp or sunset, a red or orange object, and an empty room;
    - fall: 1–2 positives where available, plus negatives like a person sitting, someone bending down, and a person on a sofa;
    - audio: smoke-alarm and baby positives (variants made by mixing in noise or lowering the level), plus negatives like speech, music, a dog bark, a microwave beep, a kettle whistle and a cat meow.
  - If a rule ends up with fewer than 3 positives or 3 negatives, the table marks it "n too small" rather than hiding it.
  - The owner's cat, fall and fire-attended footage arrives with P04. Rerun the harness then.

### 5.3 Remote Config template

Add `cloud_prompt_version` (NUMBER, default = latest version) to `remoteconfig.template.json`. Set `cloud_model_name`'s default to the model the harness recommends. It is not deployed here (see §4). The web SDK's Remote Config fetch is not App Check-enforced today; that is fine.

### 5.4 Tests

All run under `npm --prefix web test` with a fake model, and none make live calls:
- prompt building per version;
- response parsing: well-formed, extra keys, a missing rule, confidence out of range, non-JSON;
- error mapping: 429 → `quota`, a timeout;
- `decide` and `toCloudVerdict`;
- the config fallbacks;
- the harness metrics and manifest validation.

The live check is the harness run itself, and its table goes into the item Log.

## 6. Left to the builder (marked as calls)

- The exact prompt wording within the rules above, and how many tuning rounds fit the quota window.
- The frame spacing inside the 3–5 frame window (suggested: 4 frames ~500 ms apart).
- The exact harness UI, which is plain and functional (it is a tool, not judged).
- The token and cost estimate method in dry run.
- Which specific CC0 or public-domain extras to use, within the licence rules.
