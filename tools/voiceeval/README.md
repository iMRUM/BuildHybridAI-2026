# Voice eval (P49)

A local Chrome page that measures the fall check-in classifier (`web/src/checkin/`) and compares the TTS voices for spoken alerts (`web/src/voice/`). Design: `docs/superpowers/specs/2026-11-21-p49-voice-eval-design.md`.

- **Cases:** `cases/cases.json` holds the labelled replies: `tune` cases for tuning, `holdout` cases that run only after the prompt is frozen. `cases/audio/<id>.webm` holds the clips: 10 s of WebM/Opus, generated with Gemini TTS and mixed with Web Audio (distance, room echo, TV, noise). **The set is synthetic**: real rooms and real voices are harder.
- **Classify:** each clip goes through the app's real `classifyClip` and the same `toOutcome` post-processing a check-in uses. A failed call counts as `no-answer`, as in the app, and is reported as an error.
- **Ships when:** no escalating case (help, distress, nobody) comes back `ok` in any repeat, and at least 80% of the `ok` cases come back `ok`.
- **Voices:** each candidate voice says the app's alert phrases. `gemini-3.8-flash` transcribes them clean and through a noisy room. The report gives word accuracy, cost and length per phrase.

## Run

Quota project only, until Sun 2026-11-22 23:59 PT (Mon 00:00 PT). The page refuses to call after that, and on any other project.

```bash
HARNESS_ENV_DIR=<main checkout>/web npm --prefix web run voiceeval:quota   # http://localhost:5182
npm --prefix web run test:voiceeval
```

`HARNESS_ENV_DIR` points at the folder with `.env.quota.local` (the App Check debug token) when you run from a worktree.

**Billed runs on the main project (P98).** The quota projects are gone. `voiceeval:main` serves the page on `hearthguard-2026` (debug token from `.env.local`), and it calls only with `?billed=1` in the URL, still under the $5 cap. `voices=Kore,Puck` and `phrases=N` limit the voice comparison, e.g. one voice and one phrase as a smoke check:

```bash
HARNESS_ENV_DIR=<main checkout>/web npm --prefix web run voiceeval:main   # http://localhost:5182/?billed=1&voices=Kore&phrases=1
```

TTS uses the app's model and request (`gemini-3.8-flash-lite-tts`: text read verbatim, style in `speechMetadata`, WAV replies).

Open the page in **its own Chrome window**: the harness tab (P46, `bench:harness-chrome`) must stay visible. Click once on the page before generating (audio unlock). Each run stops itself at $5.

Reports are saved to `results/`.

## Results (2026-11-21, quota project)

Check-in classifier, 3 repeats per case. Full reports are in `results/`.

| config | split | outcome acc | action acc | ok kept | unsafe | $/check-in | mean / p95 |
|---|---|---|---|---|---|---|---|
| flash-lite, P34 prompt (baseline) | tune (38) | 84% | 89% | 92% | 3 | 0.00018 | 2.5 s / 14 s* |
| gemini-3.8-flash, P34 prompt | tune (38) | 82% | 89% | 100% | 7 | 0.00078 | 4.8 s / 14 s* |
| **flash-lite, v2 prompt (shipped)** | tune (38) | 87% | 92% | 83% | 1 | 0.00020 | 1.1 s / 1.3 s |
| **flash-lite, v2 prompt (shipped)** | holdout (12) | 75% | 83% | 75% (3/4) | 1 | 0.00020 | 1.3 s / 1.6 s |

\* Those runs used limited-use App Check tokens, and the token exchange returned 429 in the burst. The page now uses cached tokens.

- **Fixed by the v2 prompt:** "Estoy bien" counted as `ok`. The prompt now allows `ok` only for a reply in English, so other languages are `needs-help` (owner's call).
- **gemini-3.8-flash is ruled out.** It "heard" "I'm fine" / "I'm okay" in pure silence and room noise (c27 in all 3 repeats, and c22, c28, c29).
- **Known limit (owner, 2026-11-21):** a TV or radio saying exactly "I'm fine, I don't need help", with nobody answering, can come back `ok`. That was c33/c34 in tuning and h10 in the holdout. No prompt, model or rule on the text separates it. A "who spoke: person / device" field was tried and dropped: the model called the TV a person. The harm is limited because the primary contact is already pushed at the fall; a wrong `ok` stops only the escalation to the secondary contact, and the alert shows the heard line.
- **The reports say `ships: no` for the shipped config.** The only unsafe results are the TV trap above (accepted). The holdout kept 3 of 4 fine replies (75%, under the 80% floor; the miss was h02, a far reply that escalated). The owner accepted this on 2026-11-21 because the tuning set meets the floor.
- **The eval is kinder than real use:** it retries 429/503 and uses cached App Check tokens, while the app makes one call with a limited-use token and treats a failure as `no-answer`. Real error rates and latency are higher.
- **Safe misses:** a casual "Yeah, I'm alright. Just dropped something." (c05) and a far "I'm okay!" from another room (h02) can come back escalating.

TTS voices (`results/2026-11-21-voices.md`): six prebuilt voices × 8 alert phrases. Every voice scored 99–100% word accuracy through a large room with −35 dB noise. **Kore stays** at about $0.0018 per phrase (≈3.6 s of audio; cached per phrase, so repeats are free). That run used `gemini-3.1-flash-tts-preview`, shut down on 2026-11-17; it stays as history.

**Generate** makes only missing clips, so a rerun keeps clips made on the retired 3.1 TTS model. Delete `cases/audio/<id>.webm` to remake a clip on 3.8.
