# P33 Generate Demo Clips Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate synthetic `fall` and `fire-attended` clips with Veo on the quota project, deliver them to P04, and prove the harness scores them correctly.

**Architecture:** A bash + curl + jq script (`tools/clipgen/generate.sh`) reads `prompts.json`, calls Vertex AI Veo `predictLongRunning` (inline bytes, no bucket), polls `fetchPredictOperation`, and writes raw MP4s to `tools/clipgen/.out/` (gitignored). It then copies them into P04's owner folder. `tools/harness/clips/build.sh` makes small harness copies from `.out/`.

**Tech Stack:** bash, curl, jq, ffmpeg, gcloud (token only), Vertex AI `veo-3.1-fast-generate-001` (fallback `veo-3.1-generate-001`).

**Spec:** `docs/superpowers/specs/2026-11-21-p33-generate-demo-clips-design.md`

## Global Constraints

- Quota project `fbailogic26vrt-3058`, region `us-central1`, gcloud configuration `hearthguard-quota`; finish before 2026-11-23 midnight PT.
- No account address, token or secret in any committed file; run `bash tools/check-secrets.sh --staged` before every commit.
- Clips: 16:9, 8 s, 720p, no audio, `personGeneration: allow_adult`, no logos, no readable text, no real-person likeness.
- Every delivered clip is under 5 MB.
- Disclosed as "synthetic test footage" with model id and date in P04's `assets/LICENSES.md` and `tools/harness/clips/LICENSES.md`.
- Ask choices and approvals with `AskUserQuestion`. Do not create another worktree. Run `/pick done P33` before finishing.

## Review Focus

- The operation finishes with `raiMediaFilteredCount > 0` and no videos: the script must say "filtered by safety" for that prompt, keep going with the others, and exit non-zero. (Task 1 test `filtered_reported`)
- The operation returns an `error` object (quota, model not allowed, API disabled): the message is printed and that prompt fails, without a crash or an empty file. (Task 1 test `error_reported`)
- The token command fails (owner not signed in): stop before any request, with the setup command from the README. (Task 1 test `no_token_stops`)
- Rerun after a partial run: existing `.out/<name>.mp4` files are skipped unless `--force`, so nothing is paid for twice. (Task 1 test `skip_existing`)
- A generated MP4 still carries an audio track: the delivered copy is stripped (`-an`). (Task 1 test `audio_stripped`)

---

### Task 1: clipgen script with offline tests

**Files:**
- Create: `tools/clipgen/generate.sh`, `tools/clipgen/prompts.json`, `tools/clipgen/README.md`, `tools/clipgen/generate.test.sh`, `tools/clipgen/.gitignore` (`.out/`)

**Interfaces:**
- Produces: `bash tools/clipgen/generate.sh [--dry-run] [--force] [--deliver <dir>] [name...]`. It writes `tools/clipgen/.out/<name>.mp4` (raw output, audio stripped) and, with `--deliver <dir>`, copies each one to `<dir>/assets/.cache/owner/<name>.mp4`. The exit code is 0 only when every requested prompt produced a file.
- Env overrides for tests: `CLIPGEN_CURL` (default `curl`), `CLIPGEN_TOKEN_CMD` (default `gcloud auth print-access-token --configuration hearthguard-quota`), `CLIPGEN_POLL_S` (default 10), `CLIPGEN_MODEL` (default `veo-3.1-fast-generate-001`), `CLIPGEN_PROJECT` (default `fbailogic26vrt-3058`).
- `prompts.json`: `{ "negativePrompt": "...", "clips": [ { "name": "fall", "prompt": "...", "seed": 1 }, ... ] }` with names `fall`, `fall-b`, `fall-c`, `fire-attended`, `fire-attended-b`.

- [ ] **Step 1: Write `generate.test.sh`** in the `tools/check-secrets.test.sh` style (`ok`/`FAIL` lines, exit 1 on any failure). A fake curl script under `$tmp` answers by URL: `:predictLongRunning` → `{"name":"op/1"}`; `:fetchPredictOperation` → first `{"done":false}`, then a fixture chosen by env `FAKE_MODE` (`ok`: `{"done":true,"response":{"videos":[{"bytesBase64Encoded":"<base64 of a 1 s ffmpeg testsrc+sine mp4>","mimeType":"video/mp4"}]}}`; `filtered`: `{"done":true,"response":{"raiMediaFilteredCount":1}}`; `error`: `{"done":true,"error":{"code":403,"message":"Permission denied"}}`). It logs each request body to `$tmp/bodies`. Tests:
  - `dry_run_body`: `--dry-run fall` prints a JSON body with `.parameters.durationSeconds==8`, `.parameters.aspectRatio=="16:9"`, `.parameters.resolution=="720p"`, `.parameters.sampleCount==1`, `.parameters.generateAudio==false`, `.parameters.personGeneration=="allow_adult"`, and no `storageUri`. No curl call is made.
  - `ok_writes_file`: `FAKE_MODE=ok fall` exits 0 and `.out/fall.mp4` exists (the script uses an `.out` dir overridable by `CLIPGEN_OUT`).
  - `audio_stripped`: `ffprobe -select_streams a` on that file prints nothing.
  - `deliver_copies`: `--deliver $tmp/p04 fall` makes `$tmp/p04/assets/.cache/owner/fall.mp4`.
  - `skip_existing`: a second run makes no `predictLongRunning` call; `--force` makes one.
  - `filtered_reported`: `FAKE_MODE=filtered` exits non-zero, stderr contains `filtered by safety`, and no file is written.
  - `error_reported`: `FAKE_MODE=error` exits non-zero and stderr contains `Permission denied`.
  - `no_token_stops`: `CLIPGEN_TOKEN_CMD=false` exits non-zero, stderr contains `gcloud auth login`, and no curl call is made.
  - `unknown_name`: `nope` exits 2.
- [ ] **Step 2: Run it.** `bash tools/clipgen/generate.test.sh` gives FAIL (script missing).
- [ ] **Step 3: Implement `generate.sh`**, `prompts.json` and `.gitignore`. Endpoint: `https://us-central1-aiplatform.googleapis.com/v1/projects/$P/locations/us-central1/publishers/google/models/$M:predictLongRunning`. Poll `:fetchPredictOperation` with `{"operationName": <name>}`. Decode `.response.videos[0].bytesBase64Encoded` to a temp file, then `ffmpeg -an -c:v copy` to `.out/<name>.mp4`. Prompts follow the spec: a static high-corner security-camera view; plain, unbranded home interior; one adult; no text, signs, screens or logos. Fall: walks in, trips, falls and lies still on the floor until the end. Attended: sits calmly beside a lit candle on a table or a burning fireplace, visible the whole time. The variants change room, lighting and clothing. negativePrompt: `text, captions, logos, brand names, watermark, signage, screens, children`.
- [ ] **Step 4: Run tests.** `bash tools/clipgen/generate.test.sh`: every line `ok`, exit 0.
- [ ] **Step 5: Write the README:** purpose (P33, spec §10.4), the one-time setup (`gcloud config configurations create hearthguard-quota`, `gcloud auth login --no-launch-browser --configuration hearthguard-quota`, `gcloud config set project fbailogic26vrt-3058 --configuration hearthguard-quota`, `gcloud services enable aiplatform.googleapis.com --configuration hearthguard-quota`), usage, the deadline and billing note, and that clips are synthetic and must be listed in LICENSES. It contains no account address.
- [ ] **Step 6: Commit** after `bash tools/check-secrets.sh --staged`: `feat(P33): clipgen script for Veo demo clips on the quota`.

### Task 2: Generate and review (live; owner sign-in)

**Files:** none committed except prompt tweaks in `tools/clipgen/prompts.json`.

- [ ] **Step 1:** Ask the owner to run the README setup lines prefixed with `!` (a wait on the user: Done / Not now). Verify with `gcloud auth print-access-token --configuration hearthguard-quota >/dev/null && echo ok`. Do not print the token.
- [ ] **Step 2:** `bash tools/clipgen/generate.sh fall` (one clip first). If the model is refused, rerun with `CLIPGEN_MODEL=veo-3.1-generate-001`. If both are refused, stop and report (spec approach C is the fallback, owner's call).
- [ ] **Step 3:** Generate the rest: `bash tools/clipgen/generate.sh`.
- [ ] **Step 4:** Contact sheet per clip: `ffmpeg -i .out/<n>.mp4 -vf "fps=1,scale=320:-2,tile=4x2" -frames:v 1 $SCRATCH/sheet-<n>.jpg`. Read each one and check the action is as prompted, with no logos, text or recognisable real face. Tweak the prompt and regenerate (`--force <name>`) any clip that fails. At most 2 retries per clip; report anything still failing.
- [ ] **Step 5:** Sizes: `du -h tools/clipgen/.out/*.mp4`, each under 5 MB (else re-encode with crf 28 in the script and rerun the tests).
- [ ] **Step 6:** Deliver: `bash tools/clipgen/generate.sh --deliver /home/imry/Desktop/Imry/hackathons/BuildHybridAI-2026/.worktrees/P04` (existing files are skipped, so only the copies are made). Commit any prompt tweaks.

### Task 3: Harness copies, manifest and licences

**Files:**
- Modify: `tools/harness/clips/build.sh` (a generated section reading `../../clipgen/.out/`), `tools/harness/clips/manifest.json`, `tools/harness/clips/LICENSES.md`
- Create: `tools/harness/clips/visual/gen-fall{,-b,-c}.mp4`, `visual/gen-fire-attended{,-b}.mp4`

- [ ] **Step 1:** Add to `build.sh` a loop over the five names that calls the existing `video .../.out/<n>.mp4 visual/gen-<n>.mp4 0 8`, skipping with a message when the source is absent.
- [ ] **Step 2:** Manifest entries. The falls: `labels {"person-fallen": true}`, room `Hallway` or `Living room`, `unattended: false`, `frames {startSec: 5, count: 3, spacingMs: 600}` (after the fall). The attended clips: `labels {"fire-attended": true, "unattended-fire": false}`, `unattended: false`, `frames {startSec: 2, count: 4, spacingMs: 800}`, `note: "synthetic (Veo)"`. Frame windows may be adjusted from the contact sheets.
- [ ] **Step 3:** LICENSES rows for the five files: Author "Hearthguard (generated)", Source `tools/clipgen/prompts.json`, Licence "synthetic test footage, generated with veo-3.1-fast-generate-001 on 2026-11-21", Changes "640 px, 15 fps, 0–8 s, no audio". Use the actual model id and date.
- [ ] **Step 4:** Run `bash tools/harness/clips/build.sh`, then `npm --prefix web run test:harness`. Expected: all pass, including "is valid and every file exists".
- [ ] **Step 5:** Commit (check-secrets first): `feat(P33): synthetic fall and attended-fire clips in the harness`.

### Task 4: Harness scoring

- [ ] **Step 1:** Cloud: `HARNESS_ENV_DIR=/home/imry/Desktop/Imry/hackathons/BuildHybridAI-2026/web npm --prefix web run harness:quota`. Open `http://localhost:5180` in Chrome (owner's profile, per memory). Select the visual rules and the new clips, run a dry run, then Run. Read `window.__harness.lastRun`.
- [ ] **Step 2:** On-device: set Where = on-device, then Run. Read `window.__harness.lastDeviceRun` (personPresent per frame).
- [ ] **Step 3:** Pass: `person-fallen` matches on all fall clips, both cloud and on-device. Attended clips: `unattended-fire` no match, and `personPresent` true. If a clip fails, adjust its frame window, or regenerate with a revised prompt (back to Task 2 Step 4), and rerun. Save the markdown tables for the Log.

### Task 5: P04 branch hand-off

**Files (in `.worktrees/P04`, branch `P04-demo-footage-and-sounds-items-p04-demo-f`):** `assets/LICENSES.md`, `assets/build.sh`.

- [ ] **Step 1:** In P04's `build.sh`, set `OWNER_DUR[fall]=8` and `OWNER_DUR[fire-attended]=8`.
- [ ] **Step 2:** Add LICENSES rows for `demo/fall.mp4` and `demo/fire-attended.mp4`: Author "Hearthguard (generated)"; Source "P33 `tools/clipgen` (Vertex AI Veo, quota project)"; Licence "synthetic test footage, <model id>, <date>"; Changes "8 s, 720p, no audio". Add one line under the intro saying generated synthetic footage is used.
- [ ] **Step 3:** In P04, run `bash assets/build.sh fall fire-attended` and `bash assets/check.sh`: fall and fire-attended OK, only cat-counter missing. Commit on the P04 branch (`feat(P04): synthetic fall and attended-fire clips from P33`). If this session's worktree guard blocks git in P04, ask the owner to run the commit with `!`.
- [ ] **Step 4:** Append a dated Log line to the P04 item on that branch: fall and fire-attended delivered by P33; only cat-counter remains.
