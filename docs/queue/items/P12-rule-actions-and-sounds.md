# P12 — Rule actions and sounds

Status lives in the index (`../README.md`), not here.

## Why

Rules that act. The cat deterrent and the fire siren come from here.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4 (sound actions)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (actions, cooldown)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1 (cat story)

## Decided

- Built-in sounds: bark, clap, siren and chime, plus user upload.
- A sound plays on the device that detected the event, on the hub, or on all devices.

## Open question

Where do the sound library and uploads live? How do commands reach the node? How do cooldown semantics work across sources?

## Done when

- Phase C milestone: the custom rule "cat on the kitchen counter → bark" plays the bark on the Pixel when the cat (or the P04 cat clip) is seen by its camera; the cooldown prevents repeats.
- The siren plays on the hub for unattended fire.
- An uploaded custom sound works.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- **2026-11-20: done.**
  - **Spec:** `docs/superpowers/specs/2026-11-19-p12-rule-actions-and-sounds-design.md`. **Plan:** `docs/superpowers/plans/2026-11-19-p12-rule-actions-and-sounds.md` (Tasks 1–8).
  - **Changed:**
    - The router reports confirmed events (`onConfirmed`) and can mute a device's own audio triggers (`muteAudio`).
    - The hub's action runner plays `sound` and `siren` actions on the hub (Web Audio), on the detecting phone, or on all devices. Phones get them as a `play-sound` command over the WebRTC `cmd` channel.
    - Built-in bark, clap, siren and chime sounds, plus household uploads (Storage and Firestore, with rules).
    - "Sound is off" banner, Sounds panel, and a `?debug=actions` Test actions panel.
    - The siren loops until every event it covers is acked, Stop is pressed, or 3 min pass.
  - **Merged master (P26 escalation clips) at `0b0ece6`:** wherever an event is confirmed, the router now both records the P26 clip and emits `onConfirmed`. The own-sound mute check runs before a clip starts on audio. Both items' new test blocks are kept.
  - **Tests (at `0b0ece6`):** `npx tsc --noEmit` clean. `npm --prefix web test`: 920 passed (84 files). `npm --prefix web run test:rules`: 149 passed (7 files).
  - **Manual checks (2026-11-20).** Run against the emulators with the Pixel 7a over USB (P11 setup: `adb reverse`, local coturn, join link as `localhost`). All four pass:
    1. **Cat → bark on the Pixel.** The test rule "Cat on the kitchen counter" (`sound bark on detecting`, 30 s cooldown) was used. The Pixel's rear camera was pointed at a cat-on-counter photo on the laptop screen. Nano matched at 16:04:12, and the bark played on the Kitchen phone at 16:04:18: action log `played`, and the owner heard it. Further matches at 16:04:15 and 16:04:21 hit `cooldown`, so there was no repeat.
    2. **Siren on the hub for unattended fire.** A file source with `assets/demo/fire-unattended.mp4` raised Unattended fire, and the siren played on the Hub. "Seen it" on the alert detail stopped it: "Siren sounding" at 15:53:17, gone 2 s after the ack. This was repeated with a second event.
       - **Mute:** it was checked on a hub *file* source with audio (the fire clip with `smoke-alarm.mp3` muxed in), not the hub mic, because Chrome's localhost mic permission was still at "prompt". The same `muteAudio` path covers `local` and `file` sources. That source's audio checks logged `skipped` during the siren (15:54:07, 15:54:39) and resumed at 15:54:49, after the 15:54:43 ack plus the 2 s window. The phone's audio checks kept running, as designed.
    3. **Uploaded sound on the Pixel.** "Test beep" (a 1.5 s 880 Hz MP3, 12 KB) was uploaded through the Sounds panel and fired at the Kitchen phone from Test actions: action log `played`.
    4. **Sound-off banner.** On a fresh hub load it showed "Sound is off in this tab…", and one click anywhere cleared it.
  - **Sessions:** implemented in `8dee0ae2-50da-4290-806b-4d71d21e63c3`. Merged, checked and closed in `0b5f6347-f840-419f-b101-442b3d07427a` (`claude --resume 0b5f6347-f840-419f-b101-442b3d07427a`).
