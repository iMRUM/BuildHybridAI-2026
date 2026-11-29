# P95 — Guest hub spoken alerts fail (TTS 403)

Status lives in the index (`../README.md`), not here.

## Why

On the hosted guest demo (owner's Chrome 158 with Nano, 2026-11-29, during P94's check) every text-to-speech call, `POST firebasevertexai.googleapis.com/v1beta/projects/hearthguard-2026/models/gemini-3.1-flash-tts-preview:generateContent`, returned 403 Forbidden. Critical alerts are not read aloud, and the console shows red errors a judge may see. Other cloud calls in the same session (the cloud verifier) succeeded, so the failure is specific to the TTS model. Spoken alerts worked when P35 shipped (dev build against `hearthguard-2026`).

## Sources

- `web/src/voice/tts.ts` (`createFirebaseSynth`, `TTS_MODEL`)
- `docs/queue/items/P35-spoken-alerts-and-speak-action-tts.md` (Log: how it was verified)
- `docs/queue/items/P94-on-device-requests-say-english.md` (Log, 2026-11-29 Nano Chrome check)
- `docs/queue/knowledge-log.md` (P87 entry: AI Logic App Check standard tokens, replay protection on Monitoring)

## Decided

Owner approved adding it (2026-11-29). Judge-facing; do before P38 and P19.

## Open question

Why does the TTS model return 403 (preview model access or retirement, something guest-specific, an API restriction, App Check)? Capture the 403 response body first, then fix the cause, or make spoken alerts fail quietly if the model cannot be used.

## Done when

- A fresh guest demo on the hosted site reads a critical alert aloud, with no 403 in the console.
- Or, if the model cannot be used: spoken alerts fail quietly (no console error, the siren still sounds), and the Log says why.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added from P94's Nano Chrome check, owner approved.
- 2026-11-29: done (code; live check after deploy, below). Spec `docs/superpowers/specs/2026-11-29-p95-tts-model-migration-design.md`, plan `docs/superpowers/plans/2026-11-29-p95-tts-model-migration.md`.
  - **Cause:** `gemini-3.1-flash-tts-preview` shut down on 2026-11-17 (Firebase AI Logic docs). It answers 403 `"To access this model, you must enforce Firebase App Check."`, which is misleading: from the hosted guest page, with the same standard App Check token, `gemini-3.8-flash-lite-tts` and `gemini-3.8-flash-tts` both returned 200 `audio/wav`. App Check and P87's replay setting are not involved.
  - **What changed:** `web/src/voice/tts.ts` uses `gemini-3.8-flash-lite-tts` (owner's pick, Google's recommended replacement). The phrase is sent verbatim with style `clear and firm` in `speechMetadata` (3.8 reads text verbatim; the SDK strips the part's `type` before sending). WAV replies pass through; raw PCM is still wrapped. Price row `0.5 / 6.0` per 1M added (old row kept). README, `web/src/voice/README.md`, `docs/evidence/cost.md` updated (spoken alert now ~$0.0005-0.0008).
  - **Tests:** `npm --prefix web test` 175 files, 2302 passed + 1 expected fail; 4 new tests in `web/src/voice/tts.test.ts` (failed first: 3 of 4, the PCM-wrap one already held). `npm --prefix web run build` clean.
  - **Final review:** fresh reviewer, no Critical/Important. Deferred minors: the kept 3.1 price-row comment gives the wrong reason (the ledger stores USD at record time); unreachable old-model clips stay in IndexedDB; no test for a reply with no audio part. Rulings: `tools/clipgen` (`generate.py`, `apply_review.py`) and `tools/voiceeval` still default to the retired model (new work; clipgen is held by parked P84); the live check runs after the merge because hosting deploys from master only.
- 2026-11-29: hosted check after deploying master `45e7e35`. Fresh guest demo (Playwright Chromium, storage cleared): live bundle names `gemini-3.8-flash-lite-tts`. Rules editor "Preview phrase" → `POST .../models/gemini-3.8-flash-lite-tts:generateContent` 200, body `parts: [{text: "Off the counter!", speechMetadata: {style: "clear and firm"}}]`, console 0 errors (one warning: no on-device model in Playwright). Not checked here: a real critical alert read aloud, which needs Gemini Nano (the owner's Chrome); it uses the same synth and cache.
