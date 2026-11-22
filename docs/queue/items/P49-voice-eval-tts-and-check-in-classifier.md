# P49 — Voice eval: TTS and check-in classifier

Status lives in the index (`../README.md`), not here.

## Why

The fall check-in must hear "I'm fine" and "help" correctly. A miss either escalates a fine person or reassures nobody. Spoken alerts must sound clear at a low cost. The quota pays for many generated replies and voices.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §10.1 (fall voice check-in), §10.2 (spoken alerts)
- `docs/queue/items/P34-fall-voice-check-in-live-api.md`, `docs/queue/items/P35-spoken-alerts-and-speak-action-tts.md`
- `web/src/checkin/`, `web/src/voice/`

## Decided

- Owner, 2026-11-21: approved.
- Quota project `fbailogic26vrt-3058` is free only until Mon 2026-11-23 23:59 PT; nothing may run on it after that (billed). The judged app stays on `hearthguard-2026`.
- Starts after P34 is merged (it evaluates P34's classifier).

## Open question

Which replies to generate (calm "I'm fine", "help", groaning, silence, TV in the background, far from the mic, varied voices and accents), and which TTS voices to compare?

## Done when

- At least 30 labelled check-in replies; outcome accuracy (`ok | no-answer | needs-help`) measured on the quota and logged; no "help" reply classified `ok`.
- Best TTS voice and its cost per phrase recorded; any change merged with tests passing.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` (quota push: more eval cases, best results at the lowest price, before the quota ends Mon 2026-11-23 23:59 PT).
- 2026-11-21: done. Spec `docs/superpowers/specs/2026-11-21-p49-voice-eval-design.md`, plan `docs/superpowers/plans/2026-11-21-p49-voice-eval.md`. Session `02ec702e-267a-4829-82dd-746c54a90b11` (resume with `claude --resume 02ec702e-267a-4829-82dd-746c54a90b11`).
  - **What changed:** new page `tools/voiceeval` (`npm --prefix web run voiceeval:quota`, port 5182, quota only, refuses after 2026-11-23 23:59 PT, $5 cap per page session). 50 generated check-in replies (38 tune, 12 holdout; Gemini TTS in 20+ voices and styles, mixed with Web Audio: distance, room echo, TV/radio bed, pink noise; WebM/Opus 32 kbps like the phone records) in `tools/voiceeval/cases/`. Each clip goes through the app's real `classifyClip` + `toOutcome`. App changes: `CLASSIFY_PROMPT` v2 (ok only for an English reply from a person in the room; other languages need help; device voices are no-answer; never guess words), `toOutcome` exported, `classifyClip(model?)`, `createFirebaseSynth(voice?)`.
  - **Results** (`tools/voiceeval/results/`, 3 repeats per case):
    - Baseline P34 prompt: flash-lite 84% outcome acc, 92% of fine replies kept, 3 unsafe ("Estoy bien", 2 × TV saying "I'm fine"); gemini-3.8-flash 82% and 7 unsafe, hearing "I'm fine" in pure silence (c27 3/3), so it is ruled out.
    - Shipped flash-lite + v2 prompt: tune 87% outcome, 92% action, 83% fine kept, 1 unsafe (c33 TV), $0.00020 per check-in, 1.1 s mean; holdout (run once) 75% outcome, 83% action, 3/4 fine kept, 1 unsafe (h10 TV).
    - Tried and dropped: a `speaker: person|device|none` field with a `toOutcome` rule. The model called the TV a person, and it cost 9 points of fine replies.
  - **Owner decisions:** all replies generated; a non-English reply is needs-help; ship v2 and document the TV-says-"I'm fine" trap as a known limit (the primary contact is already pushed at the fall); accept the holdout's 3/4 fine kept.
  - **TTS voices:** Kore, Charon, Puck, Orus, Achird, Sulafat × 8 alert phrases, transcribed by gemini-3.8-flash through a large room at −35 dB noise. All scored 99–100% word accuracy. **Kore stays**, at $0.0018 per phrase (≈3.6 s; cached per phrase).
  - **Final review:** fresh reviewer, no Critical findings. Fixed: `ships()` said yes on a run with unclassified cases; retries could call after the quota deadline (the guard now runs before each attempt). Deferred minors: the eval retries 429/503 and uses cached tokens (kinder than the app); Generate keeps going after a guard refusal; the save middleware has no Origin check and hangs on a bad %-escape; renderCase cuts past 10 s silently; validateCases skips segment fields and empty TV text; the report name mixes a UTC date with local HHMM; the holdout lacks help-over-tv, whisper-far, echo-only and non-english-help; voice averages drop failed phrases silently; a formatting slip at cloudCheckin.test.ts:30.
  - **Tests:** `npm --prefix web test` 1280/1280 (120 files); `npm --prefix web run test:voiceeval` 32/32; `npm --prefix web run build` clean. Quota spend about $0.4.
- 2026-11-22: re-verified after merging master (session `20fd5fc8-6be1-43d1-b6f9-51c7ebc59bbd`): `npm --prefix web test` 1352 passed + 1 expected fail (121 files); `npm --prefix web run test:voiceeval` 32/32; `npm --prefix web run build` clean.
