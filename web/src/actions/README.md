# Rule actions and sounds (P12)

Spec: `docs/superpowers/specs/2026-11-19-p12-rule-actions-and-sounds-design.md`.

## Flow

1. The router (`inference/router/router.ts`) calls `onConfirmed` listeners once per event that ends `confirmed`: created confirmed, cloud-confirmed, or failed open. Never for `dismissed` or `pending`, and never when the Firestore write failed.
2. The hub's action runner (`runner.ts`, created by `ui/hub/useActionRunner.ts`) performs the rule's `sound`, `speak` and `siren` actions. `push` and `escalate` are server-side and ignored here.
3. A hub target plays through the tab's `SoundPlayer` (`player.ts`, Web Audio). A phone target gets `{ type: "play-sound", sound, url }` over the WebRTC `cmd` channel, and its node plays it (`nodeHandlers.ts`).

Only the hub tab that holds the hub lock has a router, so only it runs actions.

## Routing

| Action | Plays on |
|---|---|
| `sound(x, on: detecting)`, phone source (`webrtc`) | that phone only (no fallback to the hub) |
| `sound(x, on: detecting)`, any other source | the hub |
| `sound(x, on: hub)` | the hub |
| `sound(x, on: all)` | the hub and every phone source |
| `siren` | the hub, looped |
| `speak(text, on: …)` (P35) | same targets as `sound`; see `web/src/voice/README.md` for how phones get the audio |

## Spoken alerts (P35)

- `speak(text, on: …)` says a 1–120 character phrase, synthesised once per phrase (`web/src/voice/`). The log shows it as `“text”`.
- **Read critical alerts aloud** (hub switch, on by default, `localStorage` `hg.readCriticalAloud`): a confirmed `critical` event's alert text is spoken on the hub first. The siren waits for it to finish, at most 8 s from the event; if speech fails the siren starts at once. Push and the event write never wait (they happen before `onConfirmed`).
- The alerts view has **Read aloud** on any alert with text, on whichever device it is open.
- Speech mutes the hub's or phone's own mics exactly like a sound.

A device already playing a sound skips a second request for the same sound until it ends, so two cameras seeing one cat don't double-bark. A phone that is offline, or doesn't reply within 5 s, is logged (`offline` / `error`). The other targets still play.

## Our own sounds don't trigger our own mics

Before playback the runner calls `router.muteAudio(sourceIds, until)`, so audio triggers from the playing device's own mics are skipped (decision `own sound playing`). Hub playback mutes the hub's `local` and `file` sources, and phone playback mutes that phone's source. The mute starts at 10 s (the length is unknown until decoded) and is then set to the real length + 2 s. Visual checks are not affected.

## Siren

The siren loops `siren.mp3` on the hub until **Stop siren** is pressed, every event it is sounding for is acknowledged ("Seen it" / "False alarm"), or 3 minutes pass. A second siren event extends it and doesn't restart it. If the tab's sound is off, the siren waits and starts as soon as sound is turned on.

## Autoplay

Chrome blocks audio until the page has had a user gesture. The hub shows "Sound is off in this tab" with **Turn sound on**, and any click on the page unlocks it. The phone unlocks on its Start tap.

## Sounds

- Built-ins: `web/public/sounds/{bark,clap,siren,chime}.mp3` (licences in `web/public/sounds/LICENSES.md`).
- Uploads (`soundsRepo.ts`): Storage `households/{hid}/sounds/{id}` plus Firestore `households/{hid}/sounds/{id}`. Primary only; size under 1 MB; `audio/(mpeg|wav|x-wav|ogg|webm|mp4|aac|x-m4a)`; name 1–40 characters. They are managed in the hub's **Sounds** panel.
- A rule's `sound` is a built-in name or an upload id. An unknown or deleted id plays `chime`, with a console warning.
- The phone accepts only same-origin `/sounds/...`, this project's Storage bucket, or (emulator builds) the Storage emulator. In emulator builds the hub rewrites `127.0.0.1:9199` to the phone's LAN host (`phoneUrl.ts`).

**Not deployed yet:** the Firestore and Storage rules for `sounds` reach production with the next item that deploys (`hosted:firebase`).

## Testing

Open the hub with `?debug=actions` for the **Test actions** panel:

- **Create test rule** creates "Cat on the kitchen counter" with `sound(<picked>, on: detecting)` and a 30 s cooldown.
- **Fire test action** sends a synthetic confirmed event (nothing is written) to the runner. The Sound list also has **Spoken: “Off the counter!”** (a `speak` action) and **Critical alert (read aloud, then siren)**.
- The action log shows each attempt.
