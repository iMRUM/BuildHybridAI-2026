# P98 — clipgen and voiceeval TTS on gemini-3.8-flash-lite-tts

Status lives in the index (`../README.md`), not here.

## Why

`gemini-3.1-flash-tts-preview` shut down on 2026-11-17 and now answers 403 (P95). The app moved to `gemini-3.8-flash-lite-tts`, but the offline tools still default to the retired model, so a clip-generation or voice-eval TTS run fails. Not judge-facing.

## Sources

- `tools/clipgen/generate.py:28` (`TTS_MODEL`, env `CLIPGEN_TTS_MODEL`), `tools/clipgen/apply_review.py:23` (`MODELS["tts"]`)
- `tools/voiceeval/src/pricing.ts` (TTS price row), `tools/voiceeval/src/cloud.ts`, `tools/voiceeval/src/voicesPage.ts`
- `web/src/voice/tts.ts` (P95: the migrated request shape)
- `docs/queue/items/P95-guest-hub-spoken-alerts-fail-tts-403.md` (Log: cause and the 3.8 schema)

## Decided

- Owner approved adding it (2026-11-29). Same model as the app: `gemini-3.8-flash-lite-tts`.
- As in P95: the 3.8 models read text verbatim, so style instructions go in `speechMetadata.style` (`speech_metadata` in Python); unary replies are a WAV file, so do not add a second header. Price $0.50 in / $6.00 audio out per 1M (Standard, through 2026-12-31).
- Waits for P84 (it holds `tools/clipgen`).

## Open question

Does voiceeval's voice comparison still need the 3.1 results as a baseline, or are they kept only as history? Do any clipgen prompts carry inline style text that would now be spoken aloud?

## Done when

- `grep -rn "flash-tts-preview" tools/` finds only history notes or results.
- One real TTS call through each tool returns audio that plays (a short phrase is enough), and the tools' tests pass.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added from P95's final review, owner approved.
