# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Primary: anyone with a place they care about.** Repositioned 2026-11-30 (P114, spec §12). A person who wants to know when something specific happens somewhere they cannot watch all day: a kitchen while they are out, a beach where the surf turns dangerous, a field where an animal wanders in, a hillside that might smoke, a classroom. They set up a laptop as the hub, turn a spare phone into a camera, describe in plain English what to watch for, and rely on their own phone to tell them when it happens. A household caregiver (children, an older relative, a pet, a fire left unattended) is one persona among these, and the built-in home rules serve them.

**People: alert and backup contacts.** The people on the hub's People list get its alerts. A backup contact gets an alert only when nobody else answers it (escalation after 60 s).

**Second audience: hackathon judges** (until 2026-12-16). They open the hosted app in Chrome, press "Try the demo" (no login), pick demo cameras (home, sounds, science and outdoors) and watch the rules fire from bundled clips. They may also judge from the video and text alone.

## Product Purpose

**Turn any phone into a camera and tell it what to watch for.** Hearthguard is a private AI camera for any place you care about, built from a laptop and phones people already own. It watches cameras and listens to microphones for what the owner describes, and acts: it pushes an alert to their phone, sounds a siren, plays a sound on the device that saw it, speaks the alert, and escalates to a backup contact.

Custom rules lead the story: a phone joins as a camera and a rule is written from what it sees (a rubber duck on the desk); dangerous waves alert while calm waves under the same rule stay quiet; the owner's cat on the kitchen counter sets off a bark on the device that saw it. Home safety stays in the product: the owner's friend lost a house to an unattended fire, and the fire, fall and crying-baby rules come built in.

Success: a rule someone describes in one sentence fires on the right moment and stays quiet otherwise, and people trust that pictures stay on their devices unless something is probably wrong. Near term, success is also winning #BuildHybridAI 2026 (Grand Prize and Best Web/Chrome). The owner intends to keep building it as a real product after judging ends.

## Positioning

Hybrid inference is the mechanism, not decoration. Cheap non-AI triggers (frame differencing, audio loudness) decide when to look; on-device Gemini Nano on the laptop checks one frame for free and privately; cloud Gemini confirms only serious events, multi-frame checks and all audio. **Video never leaves your devices unless something is probably wrong**, and the hub shows the proof: on-device checks, cloud confirmations, and frames that left your devices, each with a reason.

## Operating Context

- **Hub:** a laptop running Chrome with on-device Nano, left on where the cameras are. Dark or light (P90), read from across a room, running for hours.
- **Camera nodes:** phones in Chrome streaming to the hub over WebRTC (signaling through Firestore); RTSP cameras through a local go2rtc relay; video-file sources for demos.
- **Alerts:** the owner's phone as an installed PWA with push (FCM): alert feed, alert detail, "Seen it" / "False alarm", read aloud, People (members and invites).
- **Demo path:** anonymous "Try the demo" opens a demo with the cameras the judge picks (home, sounds, science and outdoors), each with bundled or generated clips.
- **Real use:** Google sign-in; people join a hub's People list by invite.
- Demo hardware: Linux laptop hub, Pixel 7a as camera node and alert receiver.

## Capabilities and Constraints

- One TypeScript web app (Vite + React) for Chrome. No native apps.
- Firebase AI Logic is the only AI. No other ML (no YAMNet, MediaPipe, TF.js); triggers are plain signal processing.
- On-device Nano: single-turn text plus one JPEG/PNG image, about 9k tokens, JSON output. Audio and multi-frame checks go to the cloud. Without Nano, visual checks pause; cloud vision needs consent and runs under a per-hub daily cap.
- Rules: built-in and custom share one engine (`detect` in plain English, `modality`, `sources`, `severity: info | warning | critical`, `actions`: push, sound, siren, escalate, `cooldown`). Plain-English rule writer exists.
- "Unattended" means nobody seen in that room for 2 minutes. First alerts go to primary contacts; escalation to secondary after 60 s.
- Also built: voice check-in after a fall, spoken alerts (TTS), "While you were out" digest and Ask about your cameras.
- Terminology (P114): hub, camera, People (the UI word; `household` in code), rule, alert, "on this laptop" (teal) vs "cloud" (blue), "frames left your devices".
- Hackathon rules: App Check required; UI and submission in English; no secrets or PII in the repo; no unlicensed third-party media, logos or trademarks.
- Open: what the product becomes after judging (pricing, distribution, support) is undecided.

## Brand Commitments

- Name: Hearthguard. Mark (P129, owner 2026-11-30): the app icon, a phone camera under two signal arcs, "any phone becomes a camera" (`docs/design/mark.svg`, `mark-mono.svg`; app icons from `assets/generated/P128/appIcon.png`). It replaced the P39 lantern.
- Personality, set by the owner (P39): homely, the house in the evening with a lamp left on. Calm by default so the one loud thing, an alert, is unmistakable. Never a security console or surveillance look.
- Voice: write like a person; sentence case, plain verbs, the app's existing words.
- The owner-approved visual brief lives in `docs/design/brief.md` (with amendments from P43 and P78) and is binding for visual work.

## Evidence on Hand

- Project design: `docs/superpowers/specs/2026-11-17-hearthguard-design.md`; work queue and history: `docs/queue/`.
- Demo clips and sounds: `assets/demo/`, `assets/sounds/`, licences in `assets/LICENSES.md`.
- Generated (synthetic) media with licences: `assets/generated/<item>/LICENSES.md`; painted first-screen art in `web/public/art/`.
- Eval and cost results from P45-P50 (in the queue items and knowledge log).
- No real users, testimonials, customers, press or pricing exist. Do not invent any.

## Product Principles

1. **Calm until it matters.** The hub stays quiet so an alert is unmistakable; red means danger and nothing else.
2. **Show where every decision was made.** On-device vs cloud, and every frame that left your devices, is visible and has a reason.
3. **Privacy is a promise that stays true.** Pictures stay on your devices unless something is probably wrong; when the private path is unavailable, the product pauses or asks rather than quietly sending more.
4. **Built from what people already own.** A laptop and spare phones, no extra hardware, plain-English rules.
5. **Someone always gets told.** An alert is not done until a person has seen it; escalation exists so a missed phone does not mean a missed alert.

## Accessibility & Inclusion

WCAG 2.x AA: text contrast ≥ 4.5:1 and UI parts ≥ 3:1 in both themes (checked with `scripts/contrast-check.mjs docs/design/contrast-pairs.json`); touch targets ≥ 44 px, alert buttons 52 px; `prefers-reduced-motion` honored; Atkinson Hyperlegible Next for everything people read or tap.
