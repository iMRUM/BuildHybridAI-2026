# Hearthguard

[![Watch the Hearthguard demo on YouTube (2:19)](https://img.youtube.com/vi/DAlT8fX-cOY/maxresdefault.jpg)](https://www.youtube.com/watch?v=DAlT8fX-cOY)

▶️ **[Watch the 2-minute demo on YouTube](https://www.youtube.com/watch?v=DAlT8fX-cOY)**

**Turn any phone into a camera and tell it what to watch for.** Hearthguard is a private AI camera for any place you care about (a kitchen, a beach, a field, a classroom), built from a laptop and the phones you already own. Describe in plain English what matters there, and it watches and listens for it, then acts: it pushes an alert to your phone, plays a sound on the device that saw it, sounds a siren, speaks, and calls a backup contact if nobody answers. It runs on Gemini Nano in Chrome and asks cloud Gemini only when something is probably wrong, all through **Firebase AI Logic**.

> Built for #BuildHybridAI 2026. Platform: **Web (Chrome)**. Licence: [GPL-3.0](LICENSE).

## See it in action

**1. Use your spare phone as a camera.** A phone joins in seconds, you describe the rule in plain English, and Gemini Nano on the laptop spots the duck before one frame goes to the cloud to confirm.

![A spare Android phone joins as a camera](docs/gallery/02.jpg)

![Rule saved: on this laptop first, the cloud confirms](docs/gallery/05.jpg)

![Gemini Nano matches on-device, one frame goes to the cloud](docs/gallery/06.jpg)

**Cloud only vs hybrid, side by side.** Same clip, same rule. Without Nano every check goes to the cloud; with Nano the laptop decides first.

![Cloud only vs hybrid, side by side](docs/gallery/03.jpg)

![Both modes fire; hybrid sends far less away](docs/gallery/07.jpg)

**2. The cat on the counter.** Try the demo with no login. Nano decides on the laptop, no frame leaves the device, and the bark plays on the camera that saw it.

![Try the demo, no login](docs/gallery/08.jpg)

![Cat on the counter: decided on the laptop, 0 frames left the device](docs/gallery/09.jpg)

![The bark plays on the device that saw it](docs/gallery/10.jpg)

**3. Dangerous vs calm waves.** One rule, two beaches: the dangerous surf alerts after a cloud confirmation, the calm beach stays quiet.

![One rule, two beaches](docs/gallery/11.jpg)

![Dangerous waves: Nano on-device, then Cloud confirmed](docs/gallery/12.jpg)

![Calm waves stay quiet under the same rule](docs/gallery/13.jpg)

## Why it exists

Every place has its own "tell me when". A phone on a shelf can watch for a rubber duck appearing on the desk. A camera at the beach should alert when big waves surge up the sand, and stay quiet when the surf is calm. The maker's cat jumps on the kitchen counter and knocks things off: one sentence, "bark if the cat gets on the kitchen counter", becomes a rule that plays a bark on the device that saw the cat. Anyone can describe a new detector and an action without writing code.

Home safety comes built in. A friend of the maker lost their house to a fire that started while nobody was home. A smoke detector only helps when someone hears it, and an early alert to a phone could have saved the house. So the unattended fire, a fall and a crying baby are rules Hearthguard ships with.

Most camera products send your video to a server around the clock. Hearthguard keeps it on your devices: **video leaves your devices only when something is probably wrong**, and the hub shows the proof (every on-device check, every cloud confirmation, and every frame that left your devices, each with its reason).

> **Hearthguard complements a smoke detector. It does not replace one.** Keep certified smoke and CO alarms installed and tested. Hearthguard adds a second set of eyes and ears that can reach your phone and a backup contact when nobody is there to hear the alarm.

## Try it

1. Open **https://hearthguard-2026.web.app** in Chrome (desktop). It stays up until 2026-12-16.
2. Click **Try the demo**. No account or login is needed: you get your own temporary demo (deleted after 24 h).
3. Pick demo cameras (the cat on the counter, dangerous and calm waves, creek flooding, an unattended fire, a staged fall, a baby crying, and more), then open the hub.
4. If Chrome has on-device Gemini Nano, frames are checked on the device first. If not, the hub pauses visual checks and asks once before using the cloud (the button "Check cameras in the cloud…").

With the cameras picked by default (the home ones) plus the Nursery mic from Sounds, within about three minutes: the unattended fire fires in seconds, then the cat (~20 s, with a bark), the fall (~45 s, the person must stay still), and the baby crying (~75 s). Open the alerts view to see the alert and mark it "Seen it" or "False alarm".

## How the hybrid works

![Every decision shows where it ran and how many frames left](docs/gallery/14.jpg)

```mermaid
flowchart LR
    subgraph home["In the home (Chrome on the hub laptop)"]
        S["Sources<br/>webcam, mic, phone cameras over WebRTC,<br/>stream URLs, demo clips"] --> T["Triggers, no AI<br/>frame difference, heartbeat,<br/>loudness, smoke-alarm beep pattern"]
        T -->|"one frame"| N["Gemini Nano on the device<br/>ONLY_ON_DEVICE, one batched<br/>JSON question per frame"]
        N -->|"no match"| D["Dismissed<br/>nothing leaves your devices"]
    end
    N -->|"match on a serious rule"| C["Cloud Gemini<br/>ONLY_IN_CLOUD, newest frame or up to 5,<br/>confirms or rejects"]
    T -->|"audio trigger: 5 s clip"| C
    C -->|"confirmed"| A["Actions and alerts<br/>push, siren, sound on the device that saw it,<br/>spoken alert, voice check-in after a fall"]
    N -->|"match on a rule that needs no cloud check"| A
    C -->|"rejected: false alarm avoided"| D
    A -->|"no one acknowledges in 60 s"| E["Escalation<br/>push to secondary contacts"]
```

The app escalates in steps, from free to paid:

1. **Triggers (no AI).** Plain signal processing decides when to look: motion, a heartbeat frame, loudness, the T3/T4 smoke-alarm beep pattern. Nothing is sent anywhere. Code: `web/src/triggers/`.
2. **On-device check (Gemini Nano).** Each sampled frame becomes one batched question to Nano, covering every visual rule on that camera ("is there an open flame?", "is a person lying on the floor?", "is a cat on the counter?") and whether a person is present. It is free, private and works offline. Code: `web/src/inference/router/`.
3. **Cloud confirmation (Gemini).** Only when Nano matches a serious rule (fire, stove, fall, custom rules that ask for it) does the hub send frames to cloud Gemini to confirm: the newest frame for fire and stove, up to 5 frames for falls and custom rules. Audio always goes to the cloud, because Nano cannot hear. Code: `web/src/inference/cloud/`.
4. **Act.** Confirmed events become alerts and run the rule's actions. A fire with nobody seen in the room for 2 minutes is "unattended". For rules with an escalate action, if nobody acknowledges in 60 s, the alert goes to secondary contacts. Code: `web/src/actions/`, `functions/src/`.

**Why hybrid is essential here, not decorative.** Nano is free, private and offline, but it takes only one image plus text, needs seconds per answer, and cannot hear. The cloud model takes audio, several frames and longer context, but it costs money and means media leaves your devices. Using each where it is strong keeps the privacy promise true and the cost tiny. Measured cost of a whole judge session is about **$0.016** with Nano and $0.020 without it. The two sessions ran 3.7 and 1.5 minutes, so the fairer comparison is per minute while the demo clips loop: about **$0.004** with Nano and $0.013 without ([`docs/evidence/cost.md`](docs/evidence/cost.md)).

**When Nano is missing,** visual checks pause instead of quietly streaming frames to the cloud. Cloud vision runs only after the user agrees, and under a daily cap per browser. **When the cloud is unreachable or capped,** the app fails open and alerts on the device's verdict, so a fire is never dropped because of a network error.

The deeper walk-through (router decisions, privacy, data model, app modes) is in [`docs/architecture.md`](docs/architecture.md).

## Where Firebase AI Logic is used

Every model call goes through the Firebase AI Logic web SDK (`firebase/ai`), with App Check enforced. All calls start from one place: `web/src/firebase/ai.ts`.

| Use | Mode | Model | Code |
|---|---|---|---|
| On-device frame check: every visual rule plus "person present" in one JSON answer | `ONLY_ON_DEVICE` (Gemini Nano, image + text, `responseConstraint` JSON schema) | Chrome's Gemini Nano | `web/src/inference/router/deviceModel.ts`, prompt in `web/src/inference/router/devicePrompt.ts` |
| Cloud confirmation of a visual match (1 to 5 frames), plus bounding boxes for cameras whose hub tile has boxes on | `ONLY_IN_CLOUD`, JSON response schema | `gemini-3.5-flash-lite` (Remote Config `cloud_model_name`) | `web/src/inference/cloud/verifier.ts`, `web/src/inference/cloud/prompts.ts` |
| Audio classification: smoke alarm, baby crying, glass breaking, call for help, custom audio rules, in one call | `ONLY_IN_CLOUD`, audio input | same | `web/src/inference/cloud/verifier.ts`, clip window in `web/src/inference/router/audio.ts` |
| Cloud vision when Nano is missing (after consent, capped) | `ONLY_IN_CLOUD` | same | `web/src/inference/router/CloudVisionConsent.tsx`, `web/src/inference/router/cap.ts` |
| "While you were away" digest and Ask-your-home | `PREFER_ON_DEVICE` (text only; the answer shows where it ran) | Nano, cloud fallback | `web/src/inference/text/assistant.ts`, `web/src/inference/text/answer.ts`, `web/src/ui/hub/digest/DigestCard.tsx` |
| Plain-English rule writer: a sentence becomes a structured rule draft | `PREFER_ON_DEVICE`, JSON schema | Nano, cloud fallback | `web/src/inference/text/rulePrompt.ts`, `web/src/ui/hub/rules/writeRule.ts` |
| Spoken alerts and the `speak` action (cached per phrase) | cloud, `responseModalities: [AUDIO]` | `gemini-3.8-flash-lite-tts` | `web/src/voice/tts.ts`, `web/src/voice/cache.ts` |
| Voice check-in after a confirmed fall: asks "Are you OK?" and classifies the spoken reply | cloud, audio input, JSON | `gemini-3.5-flash-lite` (fixed in code) | `web/src/checkin/cloudCheckin.ts`, `web/src/checkin/session.ts` |
| Test a rule against the current camera frame (the frame stays on the laptop) | `ONLY_ON_DEVICE` | Nano | `web/src/ui/hub/rules/useRuleTest.ts` |

Frames never use `PREFER_ON_DEVICE`: a frame goes to the cloud only by an explicit decision the hub counts and shows. On-device requests set English output explicitly (`web/src/inference/nanoOptions.ts`).

**On the Live API.** The design planned the fall check-in on the Gemini Live API. On the web, the AI Logic SDK sends no App Check token on the Live WebSocket, so with App Check enforced the server refuses it ([firebase-js-sdk #10018](https://github.com/firebase/firebase-js-sdk/issues/10018)). The check-in therefore speaks the question in the browser, records about 10 s, and classifies the reply with one `generateContent` call (`web/src/checkin/README.md`).

**Other Firebase products:**

- **App Check** (reCAPTCHA Enterprise) is enforced for AI Logic and Firestore.
- **Remote Config** holds the cloud model name, prompt version, an on/off switch and the daily caps (`remoteconfig.template.json`).
- **Authentication:** Google sign-in for real hubs, Anonymous Auth for "Try the demo".
- **Firestore** holds households, rules, events, presence and WebRTC signalling (`firestore.rules`).
- **Cloud Storage** holds event snapshots and escalation clips (`storage.rules`).
- **Cloud Functions and FCM:** push alerts, escalation to secondary contacts, guest-household cleanup (`functions/src/notify.ts`, `functions/src/escalate.ts`, `functions/src/onEvent.ts`, `functions/src/guestSweep.ts`).
- **Hosting:** the app itself.

## Features

- **Built-in rules:** unattended fire, fire with people present, stove left on, person fallen (on the device, then confirmed in the cloud), smoke alarm, baby crying, glass breaking, call for help (audio, cloud). Glass breaking and call for help are off by default, because they are the weakest rules; turn them on in the rules editor. Defined in `web/src/rules/builtins.ts`.
- **Custom rules in plain English** ("bark if the cat gets on the kitchen counter"). The rule writer drafts the rule and you review it before saving. Rules carry actions: push, siren, a sound or a spoken phrase on the device that saw it, the hub or every device, and escalation.
- **Phones as cameras.** A phone joins by QR code and streams to the hub over WebRTC (Firestore signalling, TURN fallback), and can play sounds and speak on command (`web/src/sources/webrtc/`, `web/src/ui/node/`).
- **Stream URLs.** Paste an RTSP, RTMP, HLS or MP4 URL. Public streams go through a hosted relay, and home-network cameras use a local relay. Nothing to install for public streams (`web/src/sources/`, `tools/stream-relay/`).
- **Alerts on your phone:** an installed web app with push, an alert feed and detail with the snapshot (and bounding boxes, when that camera's tile has boxes on), read aloud, "Seen it" / "False alarm" (`web/src/ui/alerts/`).
- **Escalation and honesty about reach:** backups are pushed after 60 s, at once after a fall check-in with no answer or "help". The app says who was reached and who wasn't, and never pretends someone was told.
- **Proof on the hub:** a live count of on-device checks, cloud confirmations and frames uploaded, each with its cause. A decisions table explains why the cloud was or wasn't used (`web/src/inference/router/HybridCounter.tsx`, `web/src/ui/hub/`).
- **Cost controls:** a daily cap on cloud calls and cloud frames per browser, per-camera spacing, cached speech, and a project budget alert.

## Accuracy

Measured with the harness in `tools/harness/`, which makes every call through Firebase AI Logic with App Check, exactly as the app does. The clips are labelled, CC0, public-domain or generated (`tools/harness/clips/LICENSES.md`). Full report, misses and what was tried: [`docs/evidence/accuracy.md`](docs/evidence/accuracy.md).

**Built-in rules** (precision / recall in %, pooled over 3 to 8 repeats per clip; P46 and P55 runs, 2026-11-21 and 2026-11-22):

| rule | clips (pos / neg) | on-device (Nano) | cloud alone | app | $ per cloud call |
|---|---|---|---|---|---|
| unattended fire | 7 / 11 | 67 / 67 | 100 / 100 | 100 / 100 | $0.00054 |
| stove left on | 5 / 10 | 63 / 100 | 100 / 100 | 100 / 100 | $0.00056 |
| person fallen | 3 / 3 | 100 / 100 | 100 / 100 | 100 / 100 | $0.00120 (5 frames) |
| smoke alarm | 4 / 24 | – (audio) | 59 / 83 | 100 / 83 | $0.00081 per audio call, all four audio rules |
| baby crying | 4 / 24 | – (audio) | 100 / 100 | 100 / 100 | (same call) |
| glass breaking | 5 / 23 | – (audio) | 83 / 67 | 83 / 67 | (same call) |
| call for help | 4 / 24 | – (audio) | 78 / 58 | 78 / 58 | (same call) |

What this shows about the hybrid: Nano's false alarms on fire and stove (63 to 67 % precision) are dismissed by the cloud check, which was 100 / 100 on these clips. The beep-pattern filter on the device lifts smoke-alarm precision from 59 % (cloud alone) to 100 %. Attended fire has too few clips to report. Falls rest on 6 clips. Glass breaking and call for help are the weak rules, and we say so.

**Re-score on the judged project** (2026-11-27, app path on `hearthguard-2026`, 100 calls, `docs/evidence/runs/2026-11-27-sprint3-rescore-main.json`; app precision / recall in %):

| rule | app | cloud alone |
|---|---|---|
| smoke alarm | 100 / 100 | 67 / 100 |
| glass breaking | 75 / 46 | – |
| birdsong (custom audio rule, 26 real outdoor recordings from P70) | 89 / 94 | – |

Glass-breaking recall stays the clearest weakness.

**Custom rules beyond the home** (P53, 2026-11-22: 8 rules, generated clips, cloud alone with `gemini-3.5-flash-lite`):

| rule | kind | precision | recall |
|---|---|---|---|
| turtle hatched | visual | 100 % | 100 % |
| dangerous waves | visual | 96 % | 100 % |
| wildfire smoke | visual | 100 % | 100 % |
| animal in field | visual | 100 % | 100 % |
| flooding | visual | 73 % | 100 % |
| plants wilting | visual | 92 % | 79 % |
| chainsaw in forest | audio | 59 % | 92 % |
| frogs calling | audio | 49 % | 96 % |

Custom audio rules over-fire on similar sounds: an engine or wind counts as a chainsaw, and birds as frogs. P69 tried prompt changes on these two rules (cloud alone, precision / recall in %):

| config | chainsaw | frogs |
|---|---|---|
| shipped: flash-lite, prompt v5 | 60 / 92 | 51 / 96 |
| flash-lite, prompt v7 | 60 / 92 | 54 / 94 |
| `gemini-3.8-flash`, prompt v7 | 84 / 84 | 59 / 90 |
| `gemini-3.8-flash`, prompt v8 (describe, then match) | 100 / 83 | 94 / 42 |

P53's precision for chainsaw and frogs (59 % and 49 %) and P69's shipped row (60 % and 51 %) come from the same model and prompt v5 in separate scoring runs: P53 scored one repeat on 2026-11-22, and P69 pooled two repeats on 2026-11-23, after dropping one frog clip labelled "no frogs" that does contain frogs (59 frog clips instead of 60).

None of these was shipped: v8 loses most frog calls and needs a second call per event. Custom visual rules are not affected.

**Text and voice assistants:**

- **Digest and Ask on Gemini Nano:** 45 of 46 graded answers pass (P56). Counts, rooms and statuses are always written from the event log, never by the model (`tools/texteval/`).
- **Text assistants with the cloud fallback:** 70 of 71 graded cases pass (P48).
- **Fall check-in classifier:** evaluated on 50 synthetic replies. It fails safe on unclear audio and other languages, treating them as "needs help" or "no answer" (P49, `tools/voiceeval/`).

## Setup and run

**You need:** Node.js 22 and npm, Java 21 or later for the Firebase emulators, Chrome (for Nano: a desktop Chrome with on-device Gemini Nano available; the first call can download the model, about 22 GB of free disk is required).

```bash
git clone https://github.com/iMRUM/BuildHybridAI-2026.git
cd BuildHybridAI-2026
npm --prefix web install
npm --prefix functions install
```

**Run locally against the emulators** (Auth, Firestore, Storage; no App Check needed there):

```bash
npx -y firebase-tools@latest emulators:start --only auth,firestore,storage --project hearthguard-2026   # terminal 1
npm --prefix web run dev               # terminal 2, then open the printed localhost URL
```

Cloud AI calls in development still go to Firebase AI Logic and need a registered **App Check debug token**. Leave `VITE_APPCHECK_DEBUG_TOKEN` unset and the SDK prints a token in the browser console. Register it in the Firebase console (App Check → Apps → Manage debug tokens), or put a token you registered in a gitignored `web/.env.local`. Debug tokens are secrets: never commit them. Other optional variables (`VITE_USE_EMULATORS`, `VITE_ICE_SERVERS`, `VITE_STREAM_RELAY_URL`, `VITE_JOIN_ORIGIN`) are described in `web/src/sources/webrtc/README.md` and `tools/stream-relay/README.md`.

**Use your own Firebase project:** create a project on the Blaze plan, enable AI Logic (Gemini Developer API), App Check with reCAPTCHA Enterprise, Anonymous and Google Auth, Firestore, Storage and Functions. Then replace the web config and reCAPTCHA site key in `web/src/firebase/config.ts` and the project id in `.firebaserc`. Step-by-step notes: [`docs/firebase.md`](docs/firebase.md). The Firebase web config committed in `web/src/firebase/config.ts` is a public client identifier, not a secret. Access is guarded by App Check, Auth and the security rules. No service-account keys, debug tokens or other secrets are in the repo.

**Tests:**

```bash
npm --prefix web test                  # unit and component tests
npm --prefix web run test:rules        # Firestore and Storage rules, integration (emulators)
npm --prefix functions test            # Cloud Functions
npm --prefix web run test:harness      # accuracy harness code
bash tools/check-secrets.sh --staged   # before every commit
```

**Deploy:** `npm --prefix web run build`, then `firebase deploy --only hosting` (add `functions`, `firestore:rules`, `storage`, `remoteconfig` as needed).

**More detail** lives next to the code: `web/src/inference/router/README.md`, `web/src/inference/cloud/README.md`, `web/src/inference/text/README.md`, `web/src/triggers/README.md`, `web/src/actions/README.md`, `web/src/voice/README.md`, `web/src/checkin/README.md`, `web/src/sources/webrtc/README.md`, `tools/harness/README.md`.

## Disclosure

- **No pre-existing code.** This repository was started on 2026-11-17 for the hackathon. Everything in it was written during the hackathon.
- **AI coding assistants** (Claude Code) were used throughout, with the maker directing the design and reviewing the work.
- **Open-source dependencies** are listed in `web/package.json` and `functions/package.json` (Firebase JS SDK, React, React Router, Vite, Vitest and others). The optional stream relay runs the open-source go2rtc, downloaded at setup and not committed (`tools/go2rtc/`, `tools/stream-relay/`).
- **No machine learning outside Firebase AI Logic.** The trigger layer is plain signal processing, and a test guards against ML dependencies (`web/src/noMlDeps.test.ts`).
- **Media:** every demo clip and sound is CC0, public domain, made with ffmpeg, or AI-generated and labelled as synthetic test footage. Each file is listed with its source and licence in `assets/LICENSES.md` and `assets/generated/`. No third-party logos or trademarks.

## License

[GNU General Public License v3.0](LICENSE).
