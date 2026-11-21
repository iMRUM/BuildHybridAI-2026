# P35 — Spoken alerts and speak action (TTS)

Status lives in the index (`../README.md`), not here.

## Why

A sound file can only startle; a spoken sentence says what is wrong. Speech helps people who are not looking at a screen, and it makes the custom-rule deterrent more personal ("Off the counter!").

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §10.2 (spoken alerts)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (rule actions), §5.4 (sound actions)
- `web/src/actions/` (runner, player, node handlers from P12)
- Firebase AI Logic docs: generate speech (`gemini-3.1-flash-tts-preview`, billing not required)

## Decided

- A new rule action `speak` with the same `on:` targets as `sound`.
- Spoken audio is cached per phrase.

## Open question

Where the cache lives (memory, IndexedDB or Storage); how the PCM reaches a phone node over the data channel; how the rules editor offers `speak`; whether critical alerts are read aloud by default.

## Done when

- A custom rule with `speak("Off the counter!", on: detecting device)` speaks on the Pixel node when it matches.
- A critical alert can be read aloud on the hub.
- Repeating the same phrase makes no new TTS call (checked in tests or logs).
- `firestore.rules` accepts the new action, and the rules tests pass.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` after a review of the Devpost site (spec §10).
