# Demo clip generator (`tools/clipgen`)

Generates the synthetic demo clips the owner did not film (a staged fall and an attended fire) with **Veo on Vertex AI**, on the Sprint 2 quota project. Item P33; design `docs/superpowers/specs/2026-11-21-p33-generate-demo-clips-design.md` (spec §10.4).

This is asset tooling, outside the app. The app's runtime AI is unchanged and still runs only on Firebase AI Logic. Every generated clip is **synthetic test footage** and must be listed as such, with the model id and date, in `assets/LICENSES.md` and `tools/harness/clips/LICENSES.md`.

## Deadline and cost

The quota project `fbailogic26vrt-3058` is free only until **Mon 2026-11-23 midnight PT**. After that, use is billed. Do not run this script after that date. Existing outputs are skipped, so a rerun pays only for missing clips.

## One-time setup

Use a separate gcloud configuration, so your default account and project stay as they are. Sign in as the quota lab account. Its address stays out of the repo.

```bash
gcloud config configurations create hearthguard-quota --no-activate
gcloud auth login --no-launch-browser --configuration hearthguard-quota
gcloud config set project fbailogic26vrt-3058 --configuration hearthguard-quota
gcloud services enable aiplatform.googleapis.com --configuration hearthguard-quota
```

## Use

```bash
python3 tools/clipgen/generate.py --dry-run fall      # print the request, send nothing
python3 tools/clipgen/generate.py                     # all clips in prompts.json -> tools/clipgen/.out/
python3 tools/clipgen/generate.py --force fall-b      # redo one clip
python3 tools/clipgen/generate.py --deliver .worktrees/P04   # copy into P04's assets/.cache/owner/
bash tools/clipgen/generate.test.sh                   # offline tests (fake curl)
```

- Clips are 8 s, 16:9, 720p, with no audio (the audio track is also stripped), and `personGeneration: allow_adult`.
- The default model is `veo-3.1-fast-generate-001`. Override it with `CLIPGEN_MODEL=veo-3.1-generate-001`.
- Prompts, seeds and the negative prompt are in `prompts.json`. Keep them free of brands, text and real people.
- Review each clip before use: make a contact sheet (`ffmpeg -i .out/<n>.mp4 -vf "fps=1,scale=320:-2,tile=4x2" -frames:v 1 sheet.jpg`) and check it for logos, readable text and recognisable faces.
- Outputs in `.out/` are gitignored. Harness copies are built by `tools/harness/clips/build.sh`, and the demo copies by P04's `assets/build.sh`.

## Kinds (P45)

Each entry in `prompts.json` has a `kind` (default `video`). P45 added the other three to grow the harness eval set with labelled hard cases (design `docs/superpowers/specs/2026-11-21-p45-grow-the-eval-set-design.md`).

| kind | model (env override) | output in `.out/` | extra fields |
|---|---|---|---|
| `video` | `veo-3.1-fast-generate-001` (`CLIPGEN_MODEL`) | `<name>.mp4`, no audio | `seed` |
| `audio` | the same Veo model with `generateAudio` | `<name>.mp3`, the soundtrack only (6 s mono) | `seed`, `audioStartSec` (default 1) |
| `still` | `gemini-2.5-flash-image` (`CLIPGEN_STILL_MODEL`) | `<name>-<i>.jpg`, long side ≤ 1024 | `variants` (default 1) |
| `tts` | `gemini-3.1-flash-tts-preview` (`CLIPGEN_TTS_MODEL`) | `<name>.mp3` (mono) | `voice` (a prebuilt voice, e.g. `Kore`, `Charon`) |

- `allowScreens: true` drops "screens, television, phone" from the negative prompt for that entry, and `allowText: true` drops the text terms. Use them only for the TV and sign traps.
- `labels`, `room`, `unattended`, `batch` and `frames` are not sent to a model: the harness build and the review page read them.
- **Deadline guard:** every quota request is refused after 2026-11-23 23:59 PT (exit 3), unless `--i-know-its-billed` is given.
- `CLIPGEN_PROMPTS` points at another prompts file (tests, smoke runs).

## Review on the Pi (P45)

Every generated clip is checked by a person before it enters `tools/harness/clips/manifest.json`. See `tools/clipgen/review/` (the README section there) for the LAN review page and `sync.sh push|pull`.
