# P04 Demo Footage and Sounds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a licence-clean, reproducible demo-media library in `assets/` (videos, audio, app sounds) under 50 MB, with every file's source and licence in `assets/LICENSES.md`.

**Architecture:** `assets/build.sh` is the single source of truth. It downloads every third-party source by URL into a gitignored `assets/.cache/`, takes owner-filmed originals from `assets/.cache/owner/`, trims and transcodes with ffmpeg, and generates tones. `assets/check.sh` is the test: it fails unless every expected file exists with the right format, duration, size and a LICENSES row.

**Tech Stack:** bash, ffmpeg/ffprobe, yt-dlp, curl.

**Spec:** `docs/superpowers/specs/2026-11-18-p04-demo-footage-and-sounds-design.md`

## Global Constraints

- **Licences:** only CC0 or CC-BY (any version). No Pexels or Pixabay. No CC-NC or CC-ND.
- **Content:** no visible third-party logos, trademarks, readable brand text, or identifiable bystanders.
- **Video:** H.264 MP4, height ≤ 720, 10–20 s, no audio stream.
- **Audio:** MP3, mono, 44.1 kHz.
- **Size:** `assets/` total (excluding `.cache/`) under 50 MB.
- **Language:** English for all text.
- **Workflow:** you are already in the item's worktree; do not create another. Before finishing, run `/pick done P04`.

## Review Focus

- **A CC-BY clip with missing attribution fields.** `check.sh` must fail unless each LICENSES row has an author and a URL (Task 1).
- **A source clip with an audio track, or taller than 720 p.** The transcode must strip the audio and downscale; `check.sh` asserts both (Task 1).
- **A source URL that dies later.** `build.sh` must exit non-zero, naming the file, rather than silently skipping it (Task 1).
- **Owner footage not yet supplied.** `build.sh` skips that file with a clear "waiting for owner: <name>" message, and `check.sh` reports it as missing (Task 1).
- **A clip Nano doesn't recognise.** It is replaced, not kept (Task 5).

---

### Task 1: Build and check scaffolding, plus generated tones

**Files:**
- Create: `assets/build.sh`, `assets/check.sh`, `assets/LICENSES.md`, `assets/.gitignore` (contains `.cache/`)
- Create (output): `assets/sounds/siren.mp3`, `assets/sounds/chime.mp3`, `assets/demo/smoke-alarm.mp3`

**Interfaces:**
- Produces: `build.sh [name...]` builds every file, or only the named ones. Helper functions inside it:
  - `fetch <url> <cache-name>`: curl or yt-dlp, by URL pattern; skips if already cached.
  - `video <src> <out> <start> <dur>`
  - `audio <src> <out> <start> <dur>`
- Produces: the `EXPECTED` list inside `check.sh`, the 11 files from the spec table.
- Produces: `LICENSES.md` is one markdown table with the columns `| File | Title | Author | Source | Licence | Changes |`.

- [ ] **Step 1: Write `check.sh`.** For each expected file, it asserts:
  - the file exists;
  - for `.mp4`: codec h264, height ≤ 720, duration 10–20 s, no audio stream (via ffprobe);
  - for `.mp3`: one channel, 44100 Hz;
  - `LICENSES.md` has a row whose first cell is the file's path relative to `assets/`, with non-empty Author and Source cells and a Licence cell matching `CC0|CC-BY|generated|owner`.

  It also asserts the total of `assets/` excluding `.cache` is under 50 MB. It prints `MISSING`, `BAD` or `OK` per file, and exits 1 on any failure.
- [ ] **Step 2: Run it and confirm it fails.** `bash assets/check.sh`. Expected: 11 MISSING, exit 1.
- [ ] **Step 3: Write `build.sh` with the helpers and three generated tones.**
  - **Siren:** a sine sweep between 600 and 1200 Hz, 4 s, made with ffmpeg `aevalsrc`.
  - **Chime:** a two-note decaying sine, 880 Hz then 1320 Hz, 1.5 s.
  - **Smoke alarm:** the T3 pattern, 3100 Hz: three 0.5 s beeps with 0.5 s gaps, then 1.5 s of silence, repeated twice.

  Use `set -euo pipefail`. A missing owner file prints `waiting for owner: <name>` and continues. A failed download exits non-zero, naming the file. Add LICENSES rows for the three tones, with Licence `generated`, Author `Hearthguard (ffmpeg)`, and Source `assets/build.sh`.
- [ ] **Step 4: Run** `bash assets/build.sh && bash assets/check.sh`. Expected: the 3 tones are OK, the other 8 are MISSING.
- [ ] **Step 5: Listen-check.** Spot-check durations with ffprobe, then commit.

### Task 2: Freesound/Commons audio (baby crying, bark, clap)

**Files:** Modify `assets/build.sh` and `assets/LICENSES.md`. Output: `assets/demo/baby-crying.mp3` (about 10 s), `assets/sounds/bark.mp3` (1–3 s), `assets/sounds/clap.mp3` (≤ 1 s).

- [ ] **Step 1: Find one CC0 (preferred) or CC-BY source for each,** on Freesound (the licence shows on the sound page) or Wikimedia Commons. Record the page URL, title, author and licence. Freesound originals need login, so use the public HQ preview MP3 URL (`cdn.freesound.org/previews/...`) for `fetch`.
- [ ] **Step 2: Add the fetch and audio lines to `build.sh`,** plus the LICENSES rows. Changes: "trimmed, mono, 44.1 kHz".
- [ ] **Step 3: Run** `bash assets/build.sh && bash assets/check.sh`. Expected: these 3 are OK. Commit.

### Task 3: Fire and smoke videos

**Files:** Modify `build.sh` and `LICENSES.md`. Output: `assets/demo/fire-unattended.mp4`, `assets/demo/fire-attended.mp4`, and optionally `assets/demo/smoke.mp4`.

- [ ] **Step 1: Search Wikimedia Commons** (video, CC0/CC-BY) and YouTube's Creative Commons filter.
  - `fire-unattended`: indoor flame or smoke, nobody in frame, static camera.
  - `fire-attended`: a flame with a person visible.

  Check each licence on the source page. If nothing fits for `fire-attended`, ask the owner for the candle or fireplace shot (see Task 4's shot-list format) and read it from `.cache/owner/fire-attended.*`.
- [ ] **Step 2: Add the lines and LICENSES rows.** Then run build and check. Expected: these are OK.
- [ ] **Step 3: Logo check.** Make a 3×3 contact sheet per clip:

  ```
  ffmpeg -i X.mp4 -vf "fps=9/DUR,scale=320:-1,tile=3x3" -frames:v 1 .cache/sheet-X.jpg
  ```

  View each sheet. Reject any clip with logos, brand text or bystanders' faces. Commit.

### Task 4: Fall and cat (owner shot list where needed)

**Files:** Modify `build.sh` and `LICENSES.md`. Output: `assets/demo/fall.mp4`, `assets/demo/cat-counter.mp4`.

- [ ] **Step 1: Search CC sources for a staged fall** (a person falls and stays down, indoors, static camera). If one is found, add it as in Task 3.
- [ ] **Step 2: Send the owner one shot list** for the cat, plus the fall and the fire-attended clip if they're still needed:
  - landscape, a static phone on a surface, 20–30 s;
  - for the cat: the cat on the kitchen counter for most of the clip;
  - for the fall: walk in, fall onto a soft surface, stay down for 10 s or more;
  - no logos, screens, mail or other faces in frame;
  - drop the files into `assets/.cache/owner/` as `cat-counter.*`, `fall.*`, `fire-attended.*`.

  Their LICENSES rows use Licence `owner` (contributed under the repo's Apache-2.0) and Author `Hearthguard project owner`.
- [ ] **Step 3: When the files arrive,** run build and check, then run the Task 3 logo check on the sheets. Commit. Until then, the item stays open.

### Task 5: Nano recognition spot-check and final verification

- [ ] **Step 1: Extract one representative frame per video** to `.cache/frames/*.jpg` (ffmpeg `-ss <mid> -frames:v 1`).
- [ ] **Step 2: Run each frame through on-device Nano** using the P02 spike's prompt approach. Feed the image file in place of the webcam, as a local uncommitted tweak. Use the P02 prompt lessons:
  - "any open flame, including a candle";
  - ask `personPresent` once, at top level;
  - define confidence as P(match).

  Expected:
  - fire clips: fire = yes;
  - `fire-unattended`: personPresent = false;
  - `fire-attended`: personPresent = true;
  - fall: a person on the floor;
  - cat: a cat on a counter.

  Replace failing clips (back to Task 3 or 4). Record the results for the item Log.
- [ ] **Step 3: Final check.** `bash assets/check.sh` passes with all 11 OK (10 if smoke is omitted from `EXPECTED`), and `du -sh --exclude=.cache assets` is under 50 MB. `git status` shows `.cache/` is not tracked. Commit.
