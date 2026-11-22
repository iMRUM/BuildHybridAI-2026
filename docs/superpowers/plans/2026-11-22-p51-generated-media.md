# P51 Generated Media Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate b-roll (Veo) and music beds (Lyria) on the quota project, have the owner pick a kept set, and commit it to `assets/generated/` with prompts and licences.

**Architecture:** `tools/mediagen/generate.py` loads `tools/clipgen/generate.py` as a module (no edits to clipgen) for the Vertex client, deadline guard and the Veo `video` path, and adds a `music` kind for `lyria-002:predict`. `tools/mediagen/keep.py` copies the owner's picks into `assets/generated/` and writes `prompts.json` and `LICENSES.md` there. `tools/mediagen/pi.sh` runs the batch on the LAN Pi.

**Tech Stack:** Python 3 stdlib, curl, ffmpeg, bash, rsync/ssh, `unittest`.

**Spec:** `docs/superpowers/specs/2026-11-22-p51-generated-media-design.md`

## Global Constraints

- Quota project `fbailogic26vrt-3058`; every request refused after 2026-11-23 23:59 PT unless `--i-know-its-billed` (exit 3), via clipgen's `check_deadline`.
- `tools/clipgen/` is not edited (P45 owns it).
- No brands, logos, readable text, screens with content, recognisable faces, fire spreading or people in danger in any prompt or kept file.
- Pi address, user and key come from env (`REVIEW_HOST`, `REVIEW_USER`, `REVIEW_KEY`); never committed. SSH with `-o IdentityAgent=none`.
- Kept set in git ≤ 30 MB. Raw outputs in `tools/mediagen/.out/` (gitignored).
- Every kept file is listed in `assets/generated/LICENSES.md` as "Synthetic (generated)" with model id, date and prompt name.
- B-roll: 8 s, 16:9, 720p, no audio. Music: MP3 192 kbps stereo from Lyria's 48 kHz WAV.

## Review Focus

1. Lyria answers with no `predictions` (safety block or recitation check): report the reason, continue with other entries, exit 1. (Task 1 test `test_music_blocked_continues`.)
2. A rerun must not pay twice: existing non-empty outputs are skipped with no request sent. (Task 1 `test_skip_existing`.)
3. Running after the deadline: refused before any request, exit 3. (Task 1 `test_deadline_refuses`.)
4. `keep.py` given an unknown name or a name whose output is missing: error, nothing written. (Task 2 `test_keep_unknown_writes_nothing`.)
5. `keep.py` run twice: one LICENSES row per file, no duplicates. (Task 2 `test_keep_idempotent`.)

---

### Task 1: `tools/mediagen/generate.py` (video via clipgen, music via Lyria)

**Files:**
- Create: `tools/mediagen/generate.py`, `tools/mediagen/test_generate.py`, `tools/mediagen/.gitignore` (`.out/`)

**Interfaces:**
- Produces: CLI `python3 tools/mediagen/generate.py [--dry-run] [--force] [--i-know-its-billed] [names...]`; env `MEDIAGEN_PROMPTS` (default `tools/mediagen/prompts.json`), `MEDIAGEN_OUT` (default `tools/mediagen/.out`), `MEDIAGEN_MUSIC_MODEL` (default `lyria-002`); clipgen's `CLIPGEN_CURL`, `CLIPGEN_TOKEN_CMD`, `CLIPGEN_NOW`, `CLIPGEN_POLL_S` still apply.
- Produces: `out_path(entry: dict) -> Path` = `OUT/<name>.mp4` (video) or `OUT/<name>.mp3` (music); `music_body(spec: dict, entry: dict) -> dict`.
- Prompts schema: `{"negativePrompt": str, "musicNegativePrompt": str, "entries": [{"name", "kind": "video"|"music", "prompt", "seed"}]}`.

- [ ] **Step 1: Write failing tests** in `test_generate.py` (unittest; builds a fake curl in a temp dir like `tools/clipgen/generate.test.sh`, answering `:predictLongRunning`/`:fetchPredictOperation` with a tiny mp4 and `:predict` with `{"predictions":[{"bytesBase64Encoded":<1 s 48 kHz stereo WAV>,"mimeType":"audio/wav"}]}`; runs the script as a subprocess with `MEDIAGEN_OUT` in the temp dir and `CLIPGEN_NOW=2026-11-22T12:00:00-08:00`):
  - `test_music_body`: `music_body` gives `{"instances":[{"prompt": p, "negative_prompt": spec["musicNegativePrompt"], "seed": s}], "parameters": {}}`.
  - `test_music_writes_mp3`: a music entry produces `<name>.mp3`; `ffprobe` reports codec `mp3`, 2 channels; URL ends `/models/lyria-002:predict`.
  - `test_video_writes_mp4_without_audio`: video entry produces `<name>.mp4` with no audio stream; the Veo body has `"generateAudio": false`.
  - `test_music_blocked_continues`: fake returns `{"predictions":[]}` for entry A; entry B still written; exit 1; stderr names A.
  - `test_skip_existing`: pre-create non-empty output; no URL logged; exit 0.
  - `test_deadline_refuses`: `CLIPGEN_NOW=2026-11-24T00:00:00-08:00` → exit 3, no URL logged.
  - `test_dry_run_sends_nothing`: prints one JSON body per entry, no URL logged.
- [ ] **Step 2:** `python3 -m unittest tools/mediagen/test_generate.py -v` → fails (no module).
- [ ] **Step 3: Implement** `generate.py`: load clipgen with `importlib.util.spec_from_file_location("clipgen", <repo>/tools/clipgen/generate.py)`, set `cg.OUT = OUT` and `cg.BILLED_OK` from the flag; video entries go through `cg.generate(vx, spec, entry, dest)` (it reads `entry["seed"]`, `entry["prompt"]` and `spec["negativePrompt"]`); music calls `vx.call("predict", music_body(...), MUSIC_MODEL)`, decodes `predictions[0].bytesBase64Encoded`, and encodes with `cg.ffmpeg(name, ["-i", wav, "-c:a", "libmp3lame", "-b:a", "192k"], dest)`. Refresh the token before each entry as clipgen's `main` does. Before Step 3, check the Lyria request/response shape against current Vertex docs (context7, else web) and adjust the test if it differs.
- [ ] **Step 4:** same command → all pass. Also `bash tools/clipgen/generate.test.sh` still passes (untouched).
- [ ] **Step 5: Commit** `feat(P51): mediagen generator (Veo b-roll via clipgen, Lyria music)`.

### Task 2: `tools/mediagen/keep.py` (kept set into `assets/generated/`)

**Files:**
- Create: `tools/mediagen/keep.py`, `tools/mediagen/test_keep.py`

**Interfaces:**
- Consumes: Task 1's prompts schema and `.out/<name>.{mp4,mp3}`.
- Produces: CLI `python3 tools/mediagen/keep.py [--date YYYY-MM-DD] <name>...` (env `MEDIAGEN_PROMPTS`, `MEDIAGEN_OUT`, `MEDIAGEN_ASSETS` default `assets/generated`). Copies each file; merges entries into `assets/generated/prompts.json` (`{"entries": [{name, kind, file, model, seed, prompt, negativePrompt, date}]}`, sorted by name); rewrites `assets/generated/LICENSES.md` from that JSON as a header paragraph ("Synthetic media generated for Hearthguard with Google models on Vertex AI. Not real footage, not people or places that exist. Generated by the project; no third-party rights.") plus a table `| file | kind | licence | model | date | prompt |` with licence `Synthetic (generated)` and prompt as the entry name.

- [ ] **Step 1: Failing tests** (`test_keep.py`, temp dirs): `test_keep_copies_and_licenses` (2 names → both files copied, 2 table rows, models `veo-3.1-fast-generate-001`/`lyria-002`); `test_keep_unknown_writes_nothing` (one valid + one unknown, and one valid + one with missing output → exit 2, assets dir empty); `test_keep_idempotent` (run twice → still 2 rows, prompts.json has 2 entries); `test_keep_merges` (keep A then B → both present).
- [ ] **Step 2:** `python3 -m unittest tools/mediagen/test_keep.py -v` → fails.
- [ ] **Step 3: Implement** `keep.py`; model ids are read from the clipgen module's `MODEL` and Task 1's `MUSIC_MODEL` (import `generate.py` as a module) so they match what was used.
- [ ] **Step 4:** tests pass.
- [ ] **Step 5: Commit** `feat(P51): keep.py writes assets/generated with prompts and licences`.

### Task 3: prompts, Pi runner, README

**Files:**
- Create: `tools/mediagen/prompts.json`, `tools/mediagen/pi.sh`, `tools/mediagen/README.md`, `tools/mediagen/test_prompts.py`

**Interfaces:**
- `pi.sh run [names...]` (rsyncs `tools/clipgen/generate.py` and `tools/mediagen/{generate.py,prompts.json}` to `~/hearthguard-media/` mirroring repo paths, pushes a 1-hour token from `hearthguard-quota` to `~/hearthguard-media/.token` with umask 077, starts `generate.py` with `setsid nohup`, log `~/hearthguard-media/gen.log`); `pi.sh status` (running process + log tail); `pi.sh fetch` (rsync Pi `.out/` → local `tools/mediagen/.out/`); `pi.sh token`. The env var checks and SSH options are the same as `tools/clipgen/review/sync.sh`.
- prompts.json: 12 video entries (6 shots × 2 seeds, names `broll-<shot>-a|b`: `living-lamp`, `kitchen-hob`, `door-close`, `phone-cafe`, `house-night`, `hallway-dusk`) and 6 music entries (`music-calm-a|b`, `music-tension-a|b`, `music-resolve-a|b`). Cinematic, not security-camera framing; warm lamplight palette matching the brief. `negativePrompt` = clipgen's list minus "screens, television, phone" handling as is, plus "people's faces, fire spreading, smoke filling the room"; phone shot is face-down so the screen is not visible. `musicNegativePrompt` = "vocals, singing, lyrics, speech, harsh distortion, dramatic horror".

- [ ] **Step 1: Failing test** `test_prompts.py`: every entry has unique `name`, `kind` in {video, music}, int `seed`, unique seed per kind; 12 video + 6 music; no prompt contains any of `logo, brand, text, sign, label, face, screen showing` as a word; `dry-run` of all entries exits 0.
- [ ] **Step 2:** run → fails. **Step 3:** write prompts.json, pi.sh, README (use, deadline, Pi, review, keep, licences). `bash -n tools/mediagen/pi.sh` clean. **Step 4:** tests pass.
- [ ] **Step 5: Commit** `feat(P51): mediagen prompts, Pi runner, README`.

### Task 4: Generate, review, keep (operational; needs the owner)

- [ ] **Step 1:** Smoke on the laptop: `python3 tools/mediagen/generate.py music-calm-a broll-living-lamp-a` → both files; listen/look. Fix prompts if blocked.
- [ ] **Step 2:** Full batch on the Pi: `pi.sh run`; check `pi.sh status` until done (`pi.sh token` if it passes ~50 min); `pi.sh fetch`.
- [ ] **Step 3:** Contact sheets per video (`ffmpeg -i X.mp4 -vf "fps=1,scale=320:-2,tile=4x2" -frames:v 1 X.jpg`), inspected for faces, text, logos, screens; write `tools/mediagen/.out/review.html` (video and audio players with names). Regenerate any failing shot with a new seed before the deadline.
- [ ] **Step 4:** Owner picks (ask with names; ≤ 30 MB total). `python3 tools/mediagen/keep.py <picks>`; `du -sh assets/generated` ≤ 30 MB.
- [ ] **Step 5:** Append Log lines to `docs/queue/items/P19-demo-video.md` (kept set, folder, LICENSES, "music beds for the edit, b-roll supports but never replaces the real story") and `docs/queue/items/P40-visual-system-v2-and-first-screen.md` ("P51: no generated rasters for the UI, per brief §1; nothing to adopt"). Commit `feat(P51): kept generated media in assets/generated`.
