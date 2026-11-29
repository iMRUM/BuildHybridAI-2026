# Hearthguard architecture

The project README has the short version. This document walks through how a camera frame or a sound becomes an alert, what leaves the home and why, and where each piece lives. The approved design is `docs/superpowers/specs/2026-11-17-hearthguard-design.md` (§5, with amendments in §10 and §11).

## The pieces

```mermaid
flowchart TB
    subgraph phone["Phone (Chrome)"]
        NODE["Camera node<br/>camera + mic, plays sounds and speaks on command"]
        ALERTS["Alerts (installed web app)<br/>feed, snapshot, Seen it / False alarm"]
    end
    subgraph hub["Hub laptop (Chrome, Gemini Nano)"]
        SRC["Sources<br/>webcams, mics, phone nodes, stream URLs, demo clips"]
        TRG["Triggers<br/>motion, heartbeat, loudness, beep pattern"]
        RT["Inference router<br/>queue, batched Nano check, decisions, caps"]
        ACT["Actions<br/>sound, speak, siren, event write"]
        UI["Hub UI<br/>tiles, timeline, rules editor, hybrid counter, digest"]
        SRC --> TRG --> RT --> ACT
        RT --> UI
    end
    subgraph fb["Firebase"]
        AIL["Firebase AI Logic<br/>Gemini Nano on the device, Gemini in the cloud, TTS"]
        FS["Firestore + Storage<br/>households, rules, events, snapshots"]
        FN["Cloud Functions<br/>push, escalation sweep, invites, guest cleanup"]
        FCM["FCM web push"]
    end
    NODE -- "WebRTC media + cmd channel<br/>(signalling through Firestore)" --> SRC
    ACT -- "play-sound / speak / check-in" --> NODE
    RT <--> AIL
    ACT --> FS
    FS --> FN --> FCM --> ALERTS
```

One web app (Vite + React, TypeScript) runs in several modes, chosen after sign-in: **hub** on the laptop (`web/src/ui/hub/`), **camera node** on a phone (`web/src/ui/node/`), **alerts** on a phone (`web/src/ui/alerts/`), and **household** management (`web/src/ui/household/`). The hub is the only place on-device inference runs: the phones stream to it.

## From a frame to an event

1. **Sources** (`web/src/sources/`). Each camera or mic has a name and a room. Phone nodes stream over WebRTC with a TURN fallback (`web/src/sources/webrtc/`). Stream URLs play directly when the browser can, go through the hosted relay when public, or through a local relay on the home network (§11). Demo clips are video-file sources.
2. **Triggers** (`web/src/triggers/`). Pure signal processing on downscaled frames and the audio level: frame differencing for motion, plus a heartbeat check every 20 to 30 s, because smoke builds slowly and a fallen person does not move. Audio: loudness spikes and sustained sound, a rolling buffer, and the T3/T4 smoke-alarm beep pattern (`web/src/triggers/`). No model runs here.
3. **Queue** (`web/src/inference/router/queue.ts`). One pending frame per camera (the newest). Motion goes before heartbeat, and cameras with a recent match go first. A busy fire camera cannot starve the others. Frames older than 12 s are dropped. One Nano check runs at a time.
4. **On-device check** (`web/src/inference/router/deviceModel.ts`, `web/src/inference/router/devicePrompt.ts`). Every enabled visual rule on the camera becomes one numbered question in a single `ONLY_ON_DEVICE` call, with the frame as a JPEG and a JSON `responseConstraint`. Nano answers each rule with match and confidence, and once with `personPresent`.
5. **Decisions** (`web/src/inference/router/decisions.ts`).
   - Presence is updated first: this frame counts.
   - Fire becomes **unattended** when nobody has been seen in that room for the configured window (2 minutes by default), otherwise **attended**.
   - A person fallen needs 30 s of unbroken matches.
   - Cooldowns stop repeats while an event is open.
6. **Cloud confirmation** (`web/src/inference/cloud/verifier.ts`). Rules with `confirmInCloud` (every built-in, and custom rules that ask for it) send cloud Gemini the newest frame for fire and stove, or up to 5 frames for falls and custom rules (`ONLY_IN_CLOUD`, JSON schema). Its answer confirms or rejects the event and writes the alert text. Bounding boxes come back only for cameras whose hub tile has boxes on (`web/src/inference/router/router.ts`). A cloud "no" is logged as a false alarm avoided. If the cloud cannot answer (network error, `undecided`, the cap), the app **fails open** and alerts on the device's verdict.
7. **Audio** (`web/src/inference/router/audio.ts`). Nano cannot hear, so an audio trigger sends a 5 s, 16 kHz mono clip (2 s before and 3 s after the trigger) straight to the cloud. One call checks every audio rule on that mic. A smoke-alarm match also needs the beep pattern the device heard.
8. **Actions and events** (`web/src/actions/`). The hub writes the event to Firestore. Then it runs the rule's actions: a sound or spoken phrase (`web/src/voice/`) on the detecting device, the hub or all devices; the siren; push; escalate.

Every decision is recorded with where it ran (device or cloud), its latency, its result and why the cloud was or was not used (`web/src/inference/router/stats.ts`). The hub's hybrid counter and decisions table show these records.

## After the event

- **Push** (`functions/src/onEvent.ts`, `functions/src/notify.ts`). An event write triggers a function that sends FCM web push to the household's primary members' alert devices. If no phone has alerts on, the hub and the alert say so.
- **Escalation** (`functions/src/escalate.ts`, scheduled `escalateSweep`). Events whose rule has an escalate action and that no member acknowledged within 60 s are pushed to secondary members. The sweep runs in the cloud, so it still works if the hub loses power. The alert names who was reached and who wasn't.
- **Fall check-in** (`web/src/checkin/`). After a confirmed fall, the device that saw it asks "Are you OK?", records about 10 s, and one cloud call classifies the reply as `ok`, `needs-help` or `no-answer`. `ok` stops escalation. The other two push the secondaries at once.
- **Acknowledgement.** "Seen it" or "False alarm" in the alerts view stops escalation and is stored.

## Privacy: what leaves the home

| Data | Leaves the home when |
|---|---|
| Camera frames | Only after Nano matched a rule that confirms in the cloud, or with cloud vision switched on by the user (when Nano is missing), under a daily cap per browser |
| Audio | A 5 s clip after an audio trigger. A mic with a custom audio rule also sends its loudest 5 s every 10 min when no trigger fired, so a steady sound is not missed (P77) |
| Event snapshot | Only for confirmed events whose rule has a push or escalate action (`storage.rules`) |
| Escalation clip | About 5 s of video, only for confirmed events whose rule has an escalate action, uploaded even if someone acknowledges first (`web/src/alerts/clips.ts`) |
| Text sent to the digest, Ask and the rule writer | When Nano is unavailable (`PREFER_ON_DEVICE` falls back to the cloud), and when Nano's reply cannot be read, the app retries once in the cloud |
| Stream URLs | Never stored in Firestore. Only public streams pass through the relay, which records nothing |

Snapshots and clips are deleted after 7 days (`storage.lifecycle.json`). Guest demo households are deleted after 24 h (`functions/src/guestSweep.ts`). The hub counts "frames that left the home", each with its reason.

## Text assistants

Text never contains frames, so these use the SDK's automatic hybrid mode, `PREFER_ON_DEVICE` (`web/src/inference/text/`):

- **"While you were away" digest and Ask-your-home.** The event log is compacted to fit Nano's context. The model picks which records answer the question, and the app writes counts, rooms and statuses from the log itself, so the model never states a fact it invented. The hub labels whether the answer came from the device or the cloud.
- **Rule writer.** A sentence becomes a JSON rule draft (detect text, rooms, severity, actions). The app checks the draft and repairs small problems with a note (`web/src/ui/hub/rules/writeRule.ts`), and nothing is saved until the user presses Save.

## Data model (Firestore)

Everything lives under one household and is readable and writable only by its members (`firestore.rules`):

- `households/{hid}`: settings (unattended window, caps, demo flag).
- `members/{uid}`: role `primary` or `secondary`. `devices/{tokenId}` holds FCM tokens.
- `sources/{sourceId}`: name, room and kind. `session/current`, `nodeCandidates`, `hubCandidates` carry WebRTC signalling.
- `rules/{ruleId}`: the shared rule shape (modality, detect text, sources, severity, actions, cooldown, `confirmInCloud`, enabled). Built-ins are defined in `web/src/rules/builtins.ts` and merged with the household's overrides.
- `events/{eventId}`: rule, source, severity, device and cloud verdicts, alert text, boxes, acknowledgement, check-in outcome, delivery and escalation outcome.
- `presence/{roomKey}`: last person seen per room.
- `sounds/{soundId}`, `invites/{inviteId}`: uploaded sounds and member invites.

## Cost and abuse limits

- **Remote Config** (`remoteconfig.template.json`) holds the cloud model, prompt version, a kill switch and the daily caps on cloud calls and cloud frames, kept per hub browser (`web/src/inference/router/cap.ts`).
- Per-camera spacing of cloud checks, one Nano check at a time, and cached speech (`web/src/voice/cache.ts`) keep calls sparse.
- A budget alert sits on the project. Measured cost of a judge session is in `docs/evidence/cost.md`.
- App Check (reCAPTCHA Enterprise) is enforced for AI Logic and Firestore. All AI calls share one setup (`web/src/firebase/ai.ts`).

## Tools outside the app

These are not part of the app's runtime:

- `tools/harness/`: the accuracy harness. It runs labelled clips through the app's own triggers and verifier.
- `tools/texteval/`, `tools/voiceeval/`: evaluations of the text assistants and the check-in classifier.
- `tools/clipgen/`, `tools/mediagen/`: generated test footage and media, on a separate quota project. Every generated file is listed as synthetic in `assets/generated/`.
- `tools/stream-relay/`, `tools/go2rtc/`, `tools/turn/`: the stream relay and the TURN server.
