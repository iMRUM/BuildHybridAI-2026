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
- 2026-11-21: done. Spec `docs/superpowers/specs/2026-11-21-p35-spoken-alerts-tts-design.md`, plan `docs/superpowers/plans/2026-11-21-p35-spoken-alerts-tts.md`. Session `8372c1dd-7897-459b-b838-2acfff3ccc4d` (resume with `claude --resume 8372c1dd-7897-459b-b838-2acfff3ccc4d`).
  - **What changed:** new rule action `speak(text, on: detecting | hub | all)` (`rules/model.ts`, `firestore.rules`, rules editor "Add spoken phrase" with ▶ preview). `web/src/voice/`: Firebase AI Logic TTS (`gemini-3.1-flash-tts-preview`, voice Kore) → WAV, cached per phrase in memory and IndexedDB, at most 100 new phrases per browser per day. The hub plays speech with `SoundPlayer.playBytes`. Phones get it over the `cmd` data channel (`speak` by key, `speak-chunk` 16 KB pieces only when the phone lacks it, last 20 kept). Critical events are read aloud on the hub before the siren (hub switch "Read critical alerts aloud", on by default; the siren waits at most 8 s, no siren if acknowledged meanwhile, read-alouds queue instead of overlapping). Alerts view has **Read aloud**. `ConfirmedEvent` gained optional `alertText` (router).
  - **Tests:** `npm --prefix web test` 1073/1073 (100 files); `npm --prefix web run test:rules` 153/153; `npm --prefix web run build` clean.
  - **Live (dev build against `hearthguard-2026` AI Logic, Auth/Firestore emulators, Galaxy A7 Chrome 101 as the phone node):** hub phrase preview twice → played twice, one TTS request (`.../gemini-3.1-flash-tts-preview:generateContent` 200). After a reload, `speak("Off the counter!", on: detecting)` fired twice at the A7 from **Test actions** → the A7 showed "Played speech", zero TTS requests (IndexedDB). Critical test alert → hub said "Smoke near the stove in the Kitchen and no one is in the room." at 14:38:01, siren at 14:38:05. The phone check used a synthetic confirmed event (the same runner path a real match takes); a real camera "cat" match was not staged.
  - **Final review:** fresh reviewer; fixed the two Important findings (siren after ack/dispose during read-aloud; overlapping read-alouds) and two re-graded ones (late/hung read-aloud; failed syntheses burning the cap), each with a test that failed first. Deferred minors: phone partial-transfer and decoded-buffer memory bounds; alerts-view Read aloud does not mute a hub tab's mics on the same machine; `isLabel` reuse in `firestore.rules`; built-in editor shows a blank-phrase error only on Save.
