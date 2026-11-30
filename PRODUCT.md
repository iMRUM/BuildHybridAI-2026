# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Primary: a household caregiver.** Someone looking after a home, children, an older relative or a pet, often while they are out. They set up a laptop as the hub and spare phones as cameras, then rely on their own phone to tell them when something is actually wrong. Their job: know the home is safe without watching it, and hear about danger (fire left unattended, a fall, a crying baby, a stove left on) fast enough to act.

**Second contact.** A person who gets the alert only when the first contact does not answer (escalation after 60 s).

**Second audience: hackathon judges** (until 2026-12-16). They open the hosted app in Chrome, press "Try the demo" (no login), and watch every rule fire from bundled clips in a ready-made demo household. They may also judge from the video and text alone.

## Product Purpose

Hearthguard turns a laptop and phones people already own into a private home monitor. It watches cameras and listens to microphones, notices dangerous or unwanted events, and acts: it pushes an alert to a caregiver's phone, sounds a siren, plays a deterrent sound on the device that saw it, speaks the alert, and escalates to a second contact.

Two real stories drive it: the owner's friend lost a house to an unattended fire (the main story), and the owner's cat jumps on the kitchen counter ("cat on the kitchen counter → bark", the custom-rule story).

Success: an unattended fire is caught on-device, confirmed in the cloud, and reaches someone who acts on it; and the household trusts that pictures stay home unless something is probably wrong. Near term, success is also winning #BuildHybridAI 2026 (Grand Prize and Best Web/Chrome). The owner intends to keep building it as a real product after judging ends.

## Positioning

Hybrid inference is the mechanism, not decoration. Cheap non-AI triggers (frame differencing, audio loudness) decide when to look; on-device Gemini Nano on the laptop checks one frame for free and privately; cloud Gemini confirms only serious events, multi-frame checks and all audio. **Video never leaves the home unless something is probably wrong**, and the hub shows the proof: on-device checks, cloud confirmations, and frames that left the home, each with a reason.

## Operating Context

- **Hub:** a laptop running Chrome with on-device Nano, left on in the home. Always dark, read from across a room, running for hours.
- **Camera nodes:** phones in Chrome streaming to the hub over WebRTC (signaling through Firestore); RTSP cameras through a local go2rtc relay; video-file sources for demos.
- **Alerts:** the caregiver's phone as an installed PWA with push (FCM): alert feed, alert detail, "Seen it" / "False alarm", read aloud, household management, invites.
- **Demo path:** anonymous "Try the demo" opens a demo household with bundled clips (kitchen fire, cat on the counter, staged fall, baby crying).
- **Real use:** Google sign-in; phones join a household by invite.
- Demo hardware: Linux laptop hub, Pixel 7a as camera node and alert receiver.

## Capabilities and Constraints

- One TypeScript web app (Vite + React) for Chrome. No native apps.
- Firebase AI Logic is the only AI. No other ML (no YAMNet, MediaPipe, TF.js); triggers are plain signal processing.
- On-device Nano: single-turn text plus one JPEG/PNG image, about 9k tokens, JSON output. Audio and multi-frame checks go to the cloud. Without Nano, visual checks pause; cloud vision needs consent and runs under a per-household daily cap.
- Rules: built-in and custom share one engine (`detect` in plain English, `modality`, `sources`, `severity: info | warning | critical`, `actions`: push, sound, siren, escalate, `cooldown`). Plain-English rule writer exists.
- "Unattended" means nobody seen in that room for 2 minutes. First alerts go to primary contacts; escalation to secondary after 60 s.
- Also built: voice check-in after a fall, spoken alerts (TTS), "While you were out" digest and Ask-your-home.
- Terminology: hub, camera node, household, rule, alert, "on this laptop" (teal) vs "cloud" (blue), "frames left the home".
- Hackathon rules: App Check required; UI and submission in English; no secrets or PII in the repo; no unlicensed third-party media, logos or trademarks.
- Open: what the product becomes after judging (pricing, distribution, support) is undecided.

## Brand Commitments

- Name: Hearthguard. Mark: a hanging lantern with a ring handle and a flame, "a light kept on" (`docs/design/mark.svg`, `mark-mono.svg`).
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

1. **Calm until it matters.** The home view stays quiet so an alert is unmistakable; red means danger and nothing else.
2. **Show where every decision was made.** On-device vs cloud, and every frame that left the home, is visible and has a reason.
3. **Privacy is a promise that stays true.** Pictures stay home unless something is probably wrong; when the private path is unavailable, the product pauses or asks rather than quietly sending more.
4. **Built from what people already own.** A laptop and spare phones, no extra hardware, plain-English rules.
5. **Someone always gets told.** An alert is not done until a person has seen it; escalation exists so a missed phone does not mean a missed fire.

## Accessibility & Inclusion

WCAG 2.x AA: text contrast ≥ 4.5:1 and UI parts ≥ 3:1 in both themes (checked with `scripts/contrast-check.mjs docs/design/contrast-pairs.json`); touch targets ≥ 44 px, alert buttons 52 px; `prefers-reduced-motion` honored; Atkinson Hyperlegible Next for everything people read or tap.
