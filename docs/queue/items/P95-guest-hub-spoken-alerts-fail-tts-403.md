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
