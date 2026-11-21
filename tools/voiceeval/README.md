# Voice eval (P49)

A local Chrome page that measures the fall check-in classifier (`web/src/checkin/`) and compares the TTS voices for spoken alerts (`web/src/voice/`). Design: `docs/superpowers/specs/2026-11-21-p49-voice-eval-design.md`.

- **Cases:** `cases/cases.json` holds the labelled replies: `tune` cases for tuning, `holdout` cases that run only after the prompt is frozen. `cases/audio/<id>.webm` holds the clips: 10 s of WebM/Opus, generated with Gemini TTS and mixed with Web Audio (distance, room echo, TV, noise). **The set is synthetic**: real rooms and real voices are harder.
- **Classify:** each clip goes through the app's real `classifyClip` and the same `toOutcome` post-processing a check-in uses. A failed call counts as `no-answer`, as in the app, and is reported as an error.
- **Ships when:** no escalating case (help, distress, nobody) comes back `ok` in any repeat, and at least 80% of the `ok` cases come back `ok`.
- **Voices:** each candidate voice says the app's alert phrases. `gemini-3.8-flash` transcribes them clean and through a noisy room. The report gives word accuracy, cost and length per phrase.

## Run

Quota project only, until Mon 2026-11-23 23:59 PT. The page refuses to call after that, and on any other project.

```bash
HARNESS_ENV_DIR=<main checkout>/web npm --prefix web run voiceeval:quota   # http://localhost:5182
npm --prefix web run test:voiceeval
```

`HARNESS_ENV_DIR` points at the folder with `.env.quota.local` (the App Check debug token) when you run from a worktree.

Open the page in **its own Chrome window**: the harness tab (P46, `bench:harness-chrome`) must stay visible. Click once on the page before generating (audio unlock). Each run stops itself at $5.

Reports are saved to `results/`.
