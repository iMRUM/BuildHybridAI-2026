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
