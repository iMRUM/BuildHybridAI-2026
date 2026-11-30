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
- 2026-11-30: done. Spec `docs/superpowers/specs/2026-11-30-p98-tools-tts-3-8-design.md`, plan `docs/superpowers/plans/2026-11-30-p98-tools-tts-3-8.md` (turbo, native execution).
  - **Open question answered:** the 2026-11-21 voice results stay as history (no baseline needed). Every clipgen TTS prompt carried inline style ("Shout loudly...: Help!"), which 3.8 would have spoken.
  - **clipgen:** `TTS_MODEL` and `apply_review.py` `MODELS["tts"]` default to `gemini-3.8-flash-lite-tts`. The prompt splits at the first `": "`: style to `speechMetadata.style`, the rest spoken (`prompts.json` unchanged). A reply starting `RIFF` is decoded as WAV whatever its mimeType. Any `CLIPGEN_PROJECT` other than the quota one needs `--i-know-its-billed`. TTS goes to the Vertex `global` endpoint by default (`CLIPGEN_TTS_REGION`), because `us-central1` answered 404 for the model on `hearthguard-2026`.
  - **voiceeval:** synth sends `[{type:"text", text, speechMetadata:{style}}]` (as the app) and keeps WAV replies as they are; price row `gemini-3.8-flash-lite-tts` 0.5/6.0, 3.1 row removed; the main env calls only with `?billed=1`; `voices=` / `phrases=N` limit the comparison; `npm --prefix web run voiceeval:main`.
  - **Live check (owner's billed opt-in, hearthguard-2026, 2026-11-30):** clipgen `p45-help-kore` rc 0, mp3 mono 24 kHz 2.54 s. voiceeval Kore × 1 phrase: TTS POST 200 with `speechMetadata.style: "clear and firm"`, clean and noisy word accuracy 1.00, $0.00068, WAV with one header, 4.46 s. Both files in `assets/generated/P98/` with `LICENSES.md`.
  - **Tests:** `bash tools/clipgen/generate.test.sh` 38 ok, 0 fail (7 new: style split, no style, first colon only, WAV reply, billed project refused/override, global region; the WAV test failed on the old code: 1.06 s). `npm --prefix web run test:voiceeval` 7 files, 43 passed (new `src/tts.test.ts`, failed first on missing exports). `python3 -m unittest discover -s tools/clipgen -p 'test_*.py'` 97 run, 2 failures in `test_p53_prompts` that predate P98 (P92 renamed the classroom rule).
  - **Done when:** `grep -rn "flash-tts-preview" tools/` finds only history (2026-11-21 voices result, harness manifest/LICENSES notes for the P45 clips, README history lines) and the test asserting the old price row is gone.
  - **Final review:** fresh reviewer, no Critical/Important. Deferred minors: `--i-know-its-billed` help text still says "quota calls after the deadline"; the voices report says 8 phrases even with `phrases=N`; a prompt ending in `": "` would send empty text; voiceeval case styles keep a trailing ":" in the style; `generate()` reuses clips made on 3.1. Rulings: SDK part carries `type:"text"` (stripped by the SDK); TTS region defaults to global.
