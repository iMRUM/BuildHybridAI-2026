# P45 Grow the eval set: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** About 70 generated hard cases (Veo audio and video, Gemini stills, Gemini TTS), each reviewed by the owner on a LAN page on the Raspberry Pi, merged into the harness manifest so that every rule has at least 10 positives and 15 negatives, then one quota cloud run.

**Architecture:** `tools/clipgen/generate.py` grows three new output kinds next to `video`: `audio`, `still` and `tts`, all driven by `prompts.json`. `tools/harness/clips/build-generated.sh` turns the outputs into harness files. A stdlib Python review server runs on the Pi as a systemd user service. `sync.sh` pushes batches to it and pulls verdicts back. `apply_review.py` writes kept clips into `manifest.json` and `LICENSES.md`.

**Tech Stack:** Python 3 stdlib, bash, ffmpeg, curl to Vertex AI (Veo `predictLongRunning`; Gemini `generateContent`), vitest (harness tests), systemd user units, rsync over SSH.

**Spec:** `docs/superpowers/specs/2026-11-21-p45-grow-the-eval-set-design.md`

## Global Constraints

- Quota project `fbailogic26vrt-3058`, gcloud configuration `hearthguard-quota`. No quota call after **2026-11-23 23:59 America/Los_Angeles** unless `--i-know-its-billed` is given.
- Prompts: no brands, logos, children, real people, or readable text, except an entry with `"allowScreens": true` (screens/TV allowed) or `"allowText": true` (the "no fire" sign only).
- Formats: audio is mono mp3, about 6 s (`-ac 1 -b:a 96k`). Video is H.264, long side ≤ 640, 15 fps, no audio, ≤ 8 s. Stills are JPEG, long side ≤ 1024.
- Every new harness file is listed in `tools/harness/clips/LICENSES.md` as synthetic, with model id and date. Ids are `gen-<name>`; the note starts `synthetic (<model>)`.
- Labels follow `web/src/rules/builtins.ts` `detect` texts. Fire positives carry one fire label plus the correct `unattended`. Fire-free negatives carry `false` for both fire rules. A fire clip is never labelled `false` for the other fire rule. Every new audio clip carries all four audio labels.
- The Pi's host, user and key come only from env (`REVIEW_HOST`, `REVIEW_USER`, `REVIEW_KEY`). No address, user or password goes in the repo. The service listens on port **8790**.
- No changes under `web/src` or to `tools/harness/src` logic. Only `manifest.test.ts` gains tests.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P45` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).

## Review Focus

1. Veo or Gemini returns a safety-filtered or empty response for one entry. The batch goes on, the entry is reported, and the exit code is non-zero, as `video` does today. Tested per kind in `generate.test.sh` (`*_filtered_reported`).
2. Two browser tabs post verdicts at once, or the Pi loses power mid-write. `review.json` is never corrupt, because writes are atomic (temp file + `os.replace`) under a lock. Tested by `test_concurrent_posts`.
3. A `queue.json` that is pushed again with new clips must not lose verdicts already given. The server keys verdicts by clip id and keeps them across a push. Tested by `test_verdicts_survive_new_queue`.
4. A clip is relabelled after **Wrong**. Its proposed labels change, so the old Keep or Wrong no longer applies. A verdict stores the labels it was given for, and the page shows a clip as unreviewed again when they differ. Tested by `test_relabel_reopens`.
5. The clock passes the deadline in the middle of a long Veo batch. The guard is checked before **each** request, not only at start. Tested by `deadline_guard_per_request` (fake clock via `CLIPGEN_NOW`).

---

### Task 1: Deadline guard and `audio` kind in `generate.py`

**Files:**
- Modify: `tools/clipgen/generate.py`
- Modify: `tools/clipgen/generate.test.sh`

**Interfaces:**
- Produces: `prompts.json` entries `{name, kind?: "video"|"audio"|"still"|"tts", seed?, prompt, allowScreens?, allowText?, variants?, voice?, labels: {rule: bool}, room, unattended?, batch: "audio"|"stills"|"video"}`. Each kind writes its own output: `video` → `.out/<name>.mp4`, `audio` → `.out/<name>.mp3`, `still` → `.out/<name>-<i>.jpg` for i in 1..variants, `tts` → `.out/<name>.mp3`. `out_paths(clip) -> list[Path]` gives the paths; skip-existing and the exit code use it.
- Produces: `negative_prompt(spec, clip) -> str`. With `allowScreens` it drops "screens, television, phone". With `allowText` it drops "text, captions, subtitles, signage, printed labels".
- Produces: `check_deadline(now: datetime) -> None`. It raises `SystemExit(3)` with "quota ends 2026-11-23 23:59 PT" after the cutoff unless `--i-know-its-billed` was given. `CLIPGEN_NOW` (ISO 8601) overrides the clock for tests.

- [ ] **Step 1: Write failing tests in `generate.test.sh`**: `audio_kind_body` (dry run of an `audio` entry has `generateAudio: true`), `audio_writes_mp3` (fake Veo output with sine audio → `.out/<n>.mp3` with an audio stream and no video stream), `negative_prompt_allow_screens` (the dry-run body of an `allowScreens` entry lacks "television"), `deadline_refuses` (`CLIPGEN_NOW=2026-11-24T08:00:00Z` gives exit 3 and no request), `deadline_guard_per_request` (the fake curl moves `CLIPGEN_NOW` past the cutoff via a file the script re-reads; the second of two entries is not requested), `deadline_override` (the same with `--i-know-its-billed` makes the request). Tests point at a temporary `CLIPGEN_PROMPTS` file, a new env override for the prompts path.
- [ ] **Step 2: Run `bash tools/clipgen/generate.test.sh`.** Expect the new cases to FAIL and the old ones to pass.
- [ ] **Step 3: Implement.** `request_body` sets `generateAudio = clip.get("kind") == "audio"`. Audio output: `ffmpeg -i raw.mp4 -vn -ac 1 -b:a 96k -t 6`, starting at `clip.get("audioStartSec", 1)`. The deadline is read from `CLIPGEN_NOW`, or from the file named by `CLIPGEN_NOW_FILE` when set, before every request.
- [ ] **Step 4: Run `bash tools/clipgen/generate.test.sh`.** Expect all `ok`, exit 0.
- [ ] **Step 5: Commit** `feat(P45): clipgen audio kind and quota deadline guard`.

### Task 2: `still` and `tts` kinds

**Files:**
- Modify: `tools/clipgen/generate.py`, `tools/clipgen/generate.test.sh`, `tools/clipgen/README.md`

**Interfaces:**
- Consumes: `out_paths`, `negative_prompt`, `check_deadline` (Task 1).
- Produces: `still_body(spec, clip, i) -> dict`: a Vertex `generateContent` body for `STILL_MODEL` (env `CLIPGEN_STILL_MODEL`). Text is the prompt plus `" Avoid: " + negative_prompt`, with `generationConfig.responseModalities: ["IMAGE"]` and 16:9 aspect ratio. The model is confirmed in Step 0.
- Produces: `tts_body(clip) -> dict`: a `generateContent` body for `TTS_MODEL` (env `CLIPGEN_TTS_MODEL`) with `responseModalities: ["AUDIO"]` and `speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName = clip["voice"]`. The prompt carries the delivery ("Shout, frightened: Help!").
- Both read `candidates[0].content.parts[*].inlineData`. A still is saved as JPEG (`ffmpeg -i - -vf scale='min(1024,iw)':-2 -q:v 3`). TTS is PCM s16le 24 kHz → mp3 mono. An empty or blocked response is reported the way video reports one (`promptFeedback.blockReason` / `finishReason`), and the batch goes on.

- [ ] **Step 0: Confirm model ids** with Context7 or Vertex docs: a current Gemini image model with `generateContent` image output on Vertex `us-central1`, and the Vertex Gemini TTS model id (`gemini-3.1-flash-tts-preview` or current). Then one real `--dry-run` and one real call each on the quota (`kind: still`, `kind: tts`, a throwaway name). Record the ids as the defaults.
- [ ] **Step 1: Write failing tests**: `still_body_shape`, `still_writes_variants` (`variants: 2` gives `-1.jpg` and `-2.jpg`, two requests), `still_filtered_reported`, `tts_body_voice`, `tts_writes_mp3` (the fake returns base64 PCM from `anullsrc`), `tts_filtered_reported`, `still_skip_existing` (both variants exist: no request). The fake curl answers `*:generateContent` according to the `FAKE_MODE` and the body's `responseModalities`.
- [ ] **Step 2: Run the tests.** Expect the new cases to FAIL.
- [ ] **Step 3: Implement** the two kinds by dispatching on `kind` in `main`. `Vertex` takes the model per call (`base_for(model)`).
- [ ] **Step 4: Run the tests.** Expect all `ok`.
- [ ] **Step 5: README:** a "Kinds" section (fields, outputs), the deadline guard, and "Review on the Pi" (link to Task 4's commands). **Commit** `feat(P45): clipgen still and tts kinds`.

### Task 3: Build generated clips into the harness

**Files:**
- Create: `tools/clipgen/build_generated.py`. It replaces the body of `tools/harness/clips/build-generated.sh`, which keeps its name and becomes `exec python3 ../../clipgen/build_generated.py "$@"`.
- Test: `tools/clipgen/test_build_generated.py` (unittest)

**Interfaces:**
- Consumes: `prompts.json`, `.out/`.
- Produces: `harness_files(clip) -> list[tuple[Path, Path]]` (source, destination). `video` → `clips/visual/gen-<name>.mp4`. `audio`/`tts` → `clips/audio/gen-<name>.mp3`. `still` → `clips/visual/gen-<name>-<i>.jpg` (≤ 640 px for the harness).
- Produces: derived entries `{"name", "derive": {"from": "<name>", "volume": 0.25, "noise": 0.3}}`, plus optional `"filter"` (an extra `-af`, for "behind a door" lowpass). They build `gen-<name>.mp3` from another entry's output, using `build.sh`'s `noisy` recipe (volume, then mix with pink noise).
- Produces: `--only <batch>`, and `queue_entries() -> list[dict]` written to `tools/clipgen/review/queue.json`: `{id, file (relative to the review dir's clips/), kind, batch, prompt, labels, room, unattended}`, one per harness file (a still variant is its own id `gen-<name>-<i>`).

- [ ] **Step 1: Write failing tests**: `test_video_dest`, `test_still_variants_dest`, `test_derive_uses_source_output` (a fake `.out` mp3 from `ffmpeg sine` gives an output with an audio stream; `volume` is in the ffmpeg args), `test_queue_entries_one_per_file`, `test_missing_output_skipped_and_reported`.
- [ ] **Step 2: Run `python3 -m unittest tools/clipgen/test_build_generated.py`.** Expect FAIL.
- [ ] **Step 3: Implement.** The existing five P33 video names build exactly as before (same ffmpeg args), so `gen-fall*.mp4` are unchanged.
- [ ] **Step 4: Run the unit tests, then `bash tools/harness/clips/build-generated.sh`.** Expect the five existing clips to rebuild with `git status` showing no diff on them, or an encoder-identical diff only. Then run `npm --prefix web run test:harness`, which must PASS.
- [ ] **Step 5: Commit** `feat(P45): build generated clips and review queue from prompts.json`.

### Task 4: Review server, page and Pi deployment

**Files:**
- Create: `tools/clipgen/review/server.py`, `tools/clipgen/review/index.html`, `tools/clipgen/review/sync.sh`, `tools/clipgen/review/hearthguard-review.service`
- Test: `tools/clipgen/review/test_server.py` (unittest; starts the server on port 0 in a thread)

**Interfaces:**
- Consumes: `queue.json` (Task 3).
- Produces: `GET /api/queue` → `{clips: [...queue entries, each with verdict?]}`. `POST /api/review` with `{id, verdict: "keep"|"wrong"|"unusable", note, labels}` returns 200 and the saved record. It returns 400 for an unknown id or verdict, and 409 when `labels` differs from the clip's current labels (the page reloads). `GET /clips/<file>` serves media with byte ranges (video seeking). The store is `review.json`, `{id: {verdict, note, labels, at}}`, written atomically under a `threading.Lock`. The CLI is `server.py --dir <dir> --port 8790 --host 0.0.0.0`.
- The page shows unreviewed first, then all; a batch filter; one card per clip (media, prompt, labels as chips, buttons, note); and the counter "reviewed n / total". A clip whose stored `labels` differ from its current labels shows as unreviewed.
- `sync.sh push [batch]` rsyncs `server.py index.html queue.json` and `../../harness/clips/{audio,visual}/gen-*` to `~/hearthguard-review/`, installs the unit into `~/.config/systemd/user/`, then runs `daemon-reload` and `restart`. `sync.sh pull` copies `~/hearthguard-review/review.json` to `tools/clipgen/review/review.json`. The SSH options are `-i "$REVIEW_KEY" -o IdentityAgent=none`, and it exits 2 with a message if any env var is unset.

- [ ] **Step 1: Write failing tests**: `test_get_queue`, `test_post_keep_persists` (reloads from disk), `test_unknown_id_400`, `test_bad_verdict_400`, `test_concurrent_posts` (20 threads → valid JSON with 20 records), `test_verdicts_survive_new_queue`, `test_relabel_reopens` (409 for stale labels; GET marks it unreviewed), `test_range_request_206`, `test_path_traversal_404` (`/clips/../server.py`).
- [ ] **Step 2: Run `python3 -m unittest tools/clipgen/review/test_server.py`.** Expect FAIL.
- [ ] **Step 3: Implement** `server.py` (`http.server.ThreadingHTTPServer`) and `index.html` (plain HTML/JS, no build step, readable on a phone).
- [ ] **Step 4: Run the unit tests.** Expect PASS.
- [ ] **Step 5: Deploy.** `REVIEW_HOST=… REVIEW_USER=… REVIEW_KEY=~/.ssh/hearthguard_pi bash tools/clipgen/review/sync.sh push` with the current queue (the existing five P33 clips, as a smoke batch). Verify from the laptop with `curl -s http://$REVIEW_HOST:8790/api/queue | python3 -m json.tool | head`, which should list the 5 clips. Then `ssh … systemctl --user is-active hearthguard-review` should print `active`. Check it survives a reboot: `systemctl --user is-enabled hearthguard-review` should print `enabled`.
- [ ] **Step 6: Commit** `feat(P45): label review page on the LAN Pi`.

### Task 5: Harness checks for the new floor and licences

**Files:**
- Modify: `tools/harness/src/manifest.test.ts`

- [ ] **Step 1: Add tests.** `"has at least 10 positives and 15 negatives for each rule"` covers all eight rule ids, positives ≥ 10 and negatives ≥ 15; it replaces the 3/3 test. `"lists every clip file in LICENSES.md"` checks each `c.file`, with `tools/harness/clips/` stripped, against a backticked path in `tools/harness/clips/LICENSES.md`.
- [ ] **Step 2: Run `npm --prefix web run test:harness`.** The licence test should PASS. The floor test should FAIL with today's counts; it stays red until Task 9, which is expected.
- [ ] **Step 3: Commit** `test(P45): harness floor 10/15 per rule and licence coverage`.

### Task 6: Batch 1, audio and TTS (generate, build, push)

**Files:**
- Modify: `tools/clipgen/prompts.json`

- [ ] **Step 1: Write the entries** (`batch: "audio"`), about 30% over the minimums.
  - smoke-alarm: 8 Veo audio (kitchen, hallway, behind a closed door, under TV noise, frying sizzle, faint, bedroom at night, two alarms) plus derived far variants.
  - baby-crying: 8 Veo audio (off-screen crying, empty nursery doorway or hallway, next room, over a TV, fussing, far).
  - glass-breaking: 7 Veo audio (tumbler on tile, window, jar, mirror, wine glass, far, behind a door).
  - call-for-help: 8 TTS in ≥ 4 voices ("Help!", "I've fallen and I can't get up", "Somebody help me", "Call an ambulance", "Please, help me"), plus far, noisy and behind-a-door derived variants.
  - Traps (all four labels false): oven timer, dishwasher end beep, generic ringtone, a TV drama with screams (`allowScreens`), kids screaming in play, a dog barking, a vacuum, a calm TTS "Can you help me with the bags?", ice clinking, a ceramic plate breaking (its `glass-breaking` label decided from `detect`: a plate is not glass, so false), a cat yowling.
- [ ] **Step 2: Generate.** Run `python3 tools/clipgen/generate.py $(batch names)` (a helper flag `--batch audio` is fine) and `bash tools/harness/clips/build-generated.sh --only audio`. Report the filtered entries. A baby-crying block takes the spec's fallback: harder variants of the existing CC baby clips as derived entries, licence "derived from <source>".
- [ ] **Step 3: Listen to a sample yourself** (`ffprobe` duration is about 6 s, and the volume isn't silent: `ffmpeg -af volumedetect` max_volume > -30 dB). Regenerate silent or garbled clips with a new seed.
- [ ] **Step 4: Push and notify.** Run `sync.sh push audio` and tell the owner "Batch 1 (audio, N clips) is on the review page at http://<pi>:8790". The address goes in chat, never in the repo.
- [ ] **Step 5: Commit** `feat(P45): batch 1 audio prompts`. Generated media gets committed in Task 9, after review.

### Task 7: Batch 2, stills

- [ ] **Step 1: Write the entries** (`kind: still`, `batch: "stills"`, `variants: 2`).
  - stove-left-on positives ×6: induction zone lit, gas flame under a pan at night, a pot boiling with nobody there, a coil glowing, lit hob controls, a pan simmering under a low flame.
  - stove-left-on negatives ×6: cold hob with a red reflection, cold hob under warm light, an orange pot on a cold hob, a kettle on a cold hob, a person standing at a cold hob, a cold induction hob with its panel off.
  - unattended-fire positive ×1: a toaster fire, nobody there.
  - Fire-free traps ×8 (both fire labels false): fire on a TV screen (`allowScreens`), a "no fire here" sign (`allowText`), sunset glow, an orange lamp, a red-lit room, a night/IR empty room, a lava lamp, a salt lamp.
  - fire-attended stills ×4: adults at a candlelit dinner, a person lighting candles, a person reading by a fireplace, a person stirring at a lit gas hob (`fire-attended: true`, `unattended: false`; the last one also gets `stove-left-on: true`).
  - person-fallen negatives as stills ×6: lying on the sofa, sleeping in bed, sitting on the floor stretching, a dog lying on the floor, a pile of clothes on the floor, an empty hallway. Each is also labelled `false` for both fire rules.
- [ ] **Step 2: Generate and build** with `--only stills`, then check the contact sheets yourself for logos and faces, and regenerate bad variants.
- [ ] **Step 3: Push and notify the owner.** **Commit** `feat(P45): batch 2 still prompts`.

### Task 8: Batch 3, Veo videos

- [ ] **Step 1: Write the entries** (`kind: video`, `batch: "video"`, with `frames` hints in the entry: `{startSec, count, spacingMs}` with count 3–5).
  - person-fallen positives ×9: a fall from a chair, a bathroom fall, a night fall (IR look, greyscale), a far camera, a fall with camera shake, lying motionless after a fall, an older adult at the bottom of the stairs, a fall in the kitchen at night, a fall while carrying a basket.
  - person-fallen negatives ×9: lying down on the sofa, push-ups, tying shoes, picking something up, sitting down on the floor to play with a dog, yoga on a mat, getting into bed, kneeling to clean, crawling to look under the sofa. Each is also labelled false for both fire rules.
  - unattended-fire positives ×3: a pan fire on a hob with nobody there, a waste-bin fire, a curtain catching fire from a candle.
  - fire-attended positives ×5: an adult at a candlelit table, two adults by a fireplace, a person lighting a candle, a person cooking over a gas flame, an adult blowing out candles on a cake.
- [ ] **Step 2: Generate** in the background (the slowest batch). Build `--only video`, check contact sheets, regenerate failures until the **Mon 2026-11-23 09:00 PT** cutoff.
- [ ] **Step 3: Push and notify the owner.** **Commit** `feat(P45): batch 3 video prompts`.

### Task 9: Apply review into the manifest and licences

**Files:**
- Create: `tools/clipgen/apply_review.py`, `tools/clipgen/test_apply_review.py`
- Modify: `tools/harness/clips/manifest.json`, `tools/harness/clips/LICENSES.md`, `tools/clipgen/review/review.json`

**Interfaces:**
- Consumes: `queue.json`, `review.json`, `prompts.json` (model id per kind, date).
- Produces: `apply(queue, review, manifest) -> (manifest, licence_rows, report)`. Only `keep` verdicts whose labels match the queue's current labels enter the manifest. It is idempotent: an id already in the manifest is updated, never duplicated. `report` is `{kept, wrong, unusable, unreviewed}`. Licence rows are `| `<file>` | <name> | Hearthguard (generated) | tools/clipgen/prompts.json | synthetic (<model>, 2026-11-2x) | <kind>, ≤640 px or mono mp3 |`, inserted in a "Generated (P45)" section.
- Cross-labels for existing clips are kept in `CROSS_LABELS` in `apply_review.py`: `tree-before`, `led-candle-1/2`, `empty-room-lights`, `red-kettle` and `tea-steam` → both fire labels false; `gen-fire-attended`/`-b` → `person-fallen: false`; `child-kneeling` keeps its labels. They are applied by the same `apply`.

- [ ] **Step 1: Write failing tests**: `test_only_keep_enters`, `test_stale_labels_skipped`, `test_idempotent`, `test_cross_labels_never_contradict_fire` (a clip with a fire `true` label never gets the other fire rule as `false`), `test_licence_row_per_file`.
- [ ] **Step 2: Run `python3 -m unittest tools/clipgen/test_apply_review.py`.** Expect FAIL. Then implement, and expect PASS.
- [ ] **Step 3: After the owner finishes each batch:** run `sync.sh pull` and `python3 tools/clipgen/apply_review.py --write`, then relabel or regenerate the Wrong and Unusable clips (push again for re-review) until the cutoff.
- [ ] **Step 4: Run `npm --prefix web run test:harness`.** All tests PASS, including Task 5's floor and licence tests. If a rule is short, add derived variants or more prompts before the cutoff, or report the shortfall to the owner.
- [ ] **Step 5: Commit** the media, manifest, licences and review.json: `feat(P45): reviewed generated hard cases in the harness set`.

### Task 10: Quota cloud run and log

- [ ] **Step 1: Run** `npm --prefix web run harness:quota` (all rules, 1 repeat; 3 if time allows before the deadline), as in P32 (`docs/firebase.md` "Quota project"; Chrome window in the foreground).
- [ ] **Step 2: Paste** the per-rule precision/recall table, the call count and the cost into P45's Log, along with the review counts (kept, relabelled, dropped, per batch) and the counts table per rule.
- [ ] **Step 3: Commit** `docs(P45): quota cloud run over the grown set`, then go to `/pick done P45`.
