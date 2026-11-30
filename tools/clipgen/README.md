# Demo clip generator (`tools/clipgen`)

Generates the synthetic demo clips the owner did not film (a staged fall and an attended fire) with **Veo on Vertex AI**, on the Sprint 2 quota project. Item P33; design `docs/superpowers/specs/2026-11-21-p33-generate-demo-clips-design.md` (spec §10.4).

This is asset tooling, outside the app. The app's runtime AI is unchanged and still runs only on Firebase AI Logic. Every generated clip is **synthetic test footage** and must be listed as such, with the model id and date, in `assets/LICENSES.md` and `tools/harness/clips/LICENSES.md`.

## Deadline and cost

The quota project `fbailogic26vrt-3058` is free only until **Sun 2026-11-22 23:59 PT (Mon 00:00 PT)**. After that, use is billed. Do not run this script after that date. Existing outputs are skipped, so a rerun pays only for missing clips.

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

- A 429 (rate limit) is retried 4 times with a growing pause (`CLIPGEN_RETRIES`, `CLIPGEN_BACKOFF_S`, default 30 s).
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
| `tts` | `gemini-3.8-flash-lite-tts` (`CLIPGEN_TTS_MODEL`) | `<name>.mp3` (mono) | `voice` (a prebuilt voice, e.g. `Kore`, `Charon`) |

- `allowScreens: true` drops "screens, television, phone" from the negative prompt for that entry, and `allowText: true` drops the text terms. Use them only for the TV and sign traps.
- `labels`, `room`, `unattended`, `batch` and `frames` are not sent to a model: the harness build and the review page read them.
- **TTS prompts (P98):** the 3.8 TTS models read the text verbatim, so the delivery note before the first `": "` is sent as `speechMetadata.style` and only the rest is spoken (`"Shout loudly: Help!"` says "Help!", shouted). A prompt without `": "` is spoken whole. The P45 clips were made with `gemini-3.1-flash-tts-preview`, which shut down on 2026-11-17 (history).
- **Deadline guard:** every quota request is refused after 2026-11-30 14:00 PT (exit 3), unless `--i-know-its-billed` is given.
- **TTS region (P98):** Vertex serves `gemini-3.8-flash-lite-tts` only on the global endpoint (404 in `us-central1`, 2026-11-30): so TTS goes there by default (`CLIPGEN_TTS_REGION` overrides). Other kinds stay in `us-central1`.
- **Billed projects (P98):** the default project is the Sprint 3 quota (`fb-ailogic26vrt-3323`, deleted 2026-11-29). Any other `CLIPGEN_PROJECT` is billed and is refused (exit 3) without `--i-know-its-billed`. Example: `CLIPGEN_PROJECT=hearthguard-2026 CLIPGEN_TOKEN_CMD="gcloud auth print-access-token --account <you>" python3 tools/clipgen/generate.py --i-know-its-billed p45-help-kore`.
- `CLIPGEN_PROMPTS` points at another prompts file (tests, smoke runs).

## Review on the Pi (P45)

Every generated clip is checked by a person before it enters `tools/harness/clips/manifest.json`. The review page (`review/server.py` + `review/index.html`, Python stdlib) runs as a systemd user service on the owner's always-on LAN Pi, port 8790. It is LAN only with no login, and holds only synthetic clips and labels.

```bash
bash tools/harness/clips/build-generated.sh --only audio      # harness copies + review/queue.json
export REVIEW_HOST=<pi address> REVIEW_USER=<pi user> REVIEW_KEY=~/.ssh/<key>   # never committed
bash tools/clipgen/review/sync.sh push      # page, queue and gen-* clips to the Pi; (re)starts the service
bash tools/clipgen/review/sync.sh pull      # verdicts back into review/review.json (committed)
bash tools/clipgen/review/sync.sh status
python3 -m unittest tools/clipgen/review/test_server.py
```

The page shows each clip with its proposed labels and three buttons: **Keep**, **Wrong** and **Unusable**, plus a note. After a relabel, the clip shows as unreviewed again.

## Autonomous Pi run (P53)

P53 (custom rules beyond the home, design `docs/superpowers/specs/2026-11-21-p53-custom-rule-eval-beyond-home-design.md`) generates on the Pi with the laptop off. Its prompts come from `p53_prompts.py` (`--write` rewrites every `p53-*` entry in `prompts.json`; round 1 batches `p53-still|video|audio`, round 2 `p53r2-*`, round 3 `p53r3-*`: more variations of every scene so the Pi keeps generating until the cutoff). The rule ids and detect texts are in `tools/harness/clips/custom-rules.json`.

The Pi has its own gcloud login of the **quota lab account only** (owner decision, 2026-11-21: an exception to the 1-hour-tokens-from-the-laptop rule). One-time setup, run by the owner on the Pi:

```bash
gcloud config configurations create hearthguard-quota --no-activate
gcloud auth login --no-launch-browser --configuration hearthguard-quota
gcloud config set project fbailogic26vrt-3058 --configuration hearthguard-quota
```

Then, from the laptop:

```bash
bash tools/clipgen/review/sync.sh auto          # code + prompts + loop to the Pi; enables hearthguard-autogen
bash tools/clipgen/review/sync.sh auto-status   # unit state, free disk, last log lines
```

- `pi/autogen.sh` runs two lanes in parallel (stills; Veo audio then video), round 1 before round 2 in each, and repeats them (a rerun retries only what failed), with `CLIPGEN_STOP_AT=2026-11-23T23:59:00-08:00` and `CLIPGEN_MIN_FREE_GB=5`, which `generate.py` also enforces per request (exit 3 and 4).
- At the stop time the loop runs `gcloud auth revoke` for the lab account on the Pi and disables its unit; if the revoke fails it exits 1 and systemd retries. At the disk floor it stops generating but stays up until the stop time, so the revoke still happens. The unit needs systemd lingering on the Pi (`loginctl enable-linger`), which `sync.sh auto` checks. Afterwards, remove the Pi's access in the lab account's Google security settings as a backstop.
- `bash tools/clipgen/pi/test_autogen.sh` tests the loop offline.

## P84: long demo clips

Many clips per demo camera, each one 15 s by default (`P84_TARGET_SEC`): an 8 s Veo base, then extend calls of +7 s each. Longer chains were tested on 2026-11-29: every extend sharpens the picture further, and by 22–29 s they look artificial and fail the gate. Every extend sends only the last 8 s; Veo returns that input plus 7 s, and only the new 7 s get appended. The design is in `docs/superpowers/specs/2026-11-29-p84-many-long-demo-clips-design.md`. Everything runs on the Pi, never on the laptop.

- `p84_prompts.py`: the 8 scenarios (camera, rule text, preconditions), and 3–4 variants of segment scripts for each.
- `p84_long.py <scenario> <variant>`: builds one clip, finishing it with an atomic move.
- `p84_gate.py <scenario> <clip>`: Gemini scores the clip's realism (pass is 3 or more, the level of the approved P33 cat clip) and checks that the rule's event is visible.
- `p84_publish.py add|remove`: uploads to `gs://hearthguard-2026.firebasestorage.app/demo-clips/` and merges `manifest.json`. It refuses after the freeze, 2026-11-30 14:00 PT.
- `pi/p84_autogen.py`, the unit `pi/hearthguard-p84-autogen.service`: workers run in parallel. Scenarios below 3 kept clips (`P84_GOAL`) come first. A scenario with 20 or more attempts and under 5% kept waits until the others reach the goal, then fewest clips first. Each clip goes `staged/`, then the gate, then `final/` (published) or `rejected/` (with a `.json` reason).
- Held for review: a fall or cat clip with realism 2 and the event shown (`P84_HOLD`, owner 2026-11-29) goes to `review/clips/<scenario>/`. The page is `pi/hearthguard-p84-review.service`, the P45 review server on `~/hearthguard-p84/review`, port 8792 (tailnet/LAN). The runner applies verdicts every loop: Keep publishes, Wrong or Unusable rejects. `p84_autogen.py --hold-from-rejected <scenario> <n>` moves the n newest matching rejects there. The runner stops at `P84_STOP_AT` (2026-11-30 13:30 PT), revokes the lab login on the Pi and disables itself.
- Drive: `tools/drive-upload/install.sh p84` installs a path watcher that uploads `final/` and `rejected/` to the owner's Drive as each clip arrives.
- `p84_licenses.py`: writes `assets/generated/P84/LICENSES.md` from the manifest.

Setup (done 2026-11-29):

1. Pi: `gcloud auth login --no-launch-browser --configuration hearthguard-quota` (the lab account).
2. Laptop, as the owner: `gcloud storage buckets add-iam-policy-binding gs://hearthguard-2026.firebasestorage.app --member=user:<lab account> --role=roles/storage.objectAdmin`. This puts no key file and no owner account on the Pi.
3. Copy `tools/clipgen`, `tools/mediagen` and `tools/drive-upload` to `~/hearthguard-p84/tools/` on the Pi. Then copy the unit to `~/.config/systemd/user/`, run `systemctl --user enable --now hearthguard-p84-autogen`, and run `bash ~/hearthguard-p84/tools/drive-upload/install.sh p84`.

Cleanup after the freeze:

1. On the laptop: `gcloud storage buckets remove-iam-policy-binding gs://hearthguard-2026.firebasestorage.app --member=user:<lab account> --role=roles/storage.objectAdmin`.
2. Check that the runner revoked the lab login on the Pi: `gcloud auth list` there should show no lab credential.
3. Run `python3 tools/clipgen/p84_licenses.py` and commit the result.

Tests: `python3 -m unittest tools/clipgen/test_p84.py` and `bash tools/drive-upload/test.sh`.
