# Hearthguard: hybrid-AI home safety monitor (project design)

*Hearthguard is a working name (builder's call; rename freely).*
Date: 2026-11-17. Hackathon: #BuildHybridAI 2026 (Firebase AI Logic).
Submission deadline: **2026-11-30 14:00 PST**. Internal target: submitted by **2026-11-29**.

## §1 Intent and why

Turn a laptop and spare phones the user already owns into a private home monitor. It watches cameras and listens to microphones, notices dangerous or unwanted events, and acts on them: it alerts a caregiver's phone, sounds a siren, or plays a deterrent sound.

Two real stories drive the project:

- **The main story (fire).** The owner's friend lost their house to an *unattended* fire, and an early alert could have saved it. The most important event is therefore smoke or fire **while nobody is around**.
- **The second story (the cat).** The owner's cat jumps on the kitchen counter and knocks things off. A plain-English rule, "cat on the kitchen counter → play a barking sound", should make the cat jump down. This shows that users can define their own detectors and actions.

The owner's goal is to **win the hackathon** (Grand Prize $10k, and Best Web/Chrome $3k; one entry can win both). Official judging (Rules §8):

- **Stage One** is pass/fail: every submission requirement is met.
- **Stage Two** scores four equally weighted criteria from 1 to 5 each and averages them:
  - **Technological Implementation:** "How well is the project built, and how effectively does it use Firebase AI Logic hybrid inference as part of the solution?"
  - **Design:** "a complete, coherent product experience, not just a technical proof of concept"
  - **Potential Impact:** "a credible, specific case for solving a real problem for a real audience … based on what's demonstrated"
  - **Quality of the Idea:** "a creative, non-obvious use of Firebase AI Logic" plus "genuine understanding of the problem space"
- **Ties** are broken by the criteria in that order, so Technological Implementation counts most in a tie.
- Judges may judge **from the video and text alone**, so the video must carry the whole case on its own.

Every design choice below should help with at least one criterion.

**Why hybrid is essential here, not decorative.** The on-device model (Gemini Nano) is free and private and works offline, but it takes only text plus one image, answers in seconds, and cannot hear. The cloud model can take audio, several frames, and longer context, but it costs money and means sending media off the home network. So the app escalates in steps (§5): cheap non-AI triggers, then an on-device check of one frame, then cloud confirmation only for serious events and for sound. **Video never leaves the home unless something is probably wrong.**

## §2 Goal state ("ready")

Ready means all of the following are true by 2026-11-29:

1. A deployed web app on Firebase Hosting, using real Firebase AI Logic calls (no mocked responses), that the owner can demo end to end:
   - The laptop (Chrome, on-device Nano) acts as the **hub**.
   - The Pixel 7a joins as a **camera node** (camera + mic) and also receives **push alerts**.
   - The built-in **unattended-fire** rule fires on a fire scene with no person present, sends a push, sounds the siren, and escalates to a second contact if no one acknowledges it.
   - A custom rule, **"cat on the kitchen counter → bark"**, plays the sound on the device that saw the cat.
   - **Baby crying** (audio, cloud) and **person fallen** (on-device, then cloud confirmation) work.
   - The dashboard shows a live count of **on-device vs cloud** decisions.
2. A public GitHub repo with an OSI license (Apache-2.0), a README with setup and run steps, and an architecture section explaining the hybrid design.
3. A public YouTube video of **3 minutes or less**, opening with the fire story.
4. A Devpost submission with an English description of how Firebase AI Logic is used, the features, the value proposition and the hybrid design. The platform selected is **Web (Chrome)**.
5. **Judges can test it free and without restriction** (Rules §6 "Testing") at the hosted URL until judging ends on **2026-12-16**:
   - A **"Try the demo"** button signs in with Firebase Anonymous Auth. No account or login is needed, so no credentials have to go in the testing instructions.
   - The demo opens a ready-made **demo household** whose cameras are bundled video files: a kitchen fire, the cat on the counter, a staged fall, and baby crying audio. A judge with just Chrome sees every rule fire.
   - Real use signs in with Google.
   - Each household has a generous daily cap on cloud calls, and the project has a budget alert, so the open app cannot run up a large bill.
   - The hosted app and Firebase project must stay up until 2026-12-16.

## §3 Constraints

- **Hackathon rules** (official Rules §6 and the Devpost overview, read 2026-11-17):
  - **What to build:** a Gen AI app using Firebase AI Logic "along with supported firebase products such as: AppCheck, RemoteConfig, Firestore and Authentication".
  - **Platform:** Web (Chrome) integrating Gemini Nano 4 via Firebase AI Logic. A multi-platform solution is "preferred", not required; see §8.
  - **App Check** is required; debug tokens are accepted.
  - **Functionality:** the project must install and run consistently and work as shown in the video.
  - **Testing access:** free and without restriction until judging ends. If the site is private, login credentials go in the testing instructions.
  - **No secrets in the submission:** no production API keys, live Cloud project secrets or PII in the repo, the submission form or the testing instructions.
  - **Repo:** public on GitHub, with all source, assets and instructions, and the value proposition. Firebase AI Logic must be imported and actually called in code, not just named in the README. An open-source license file (Apache preferred) must show in the repo's About section.
  - **Code freeze:** commits after the deadline are not evaluated.
  - **Video:** public on YouTube, 3 minutes or less (only the first 3 minutes count), in English or with English subtitles, and showing the project working on its platform.
  - **Content:** the video and app must not show third-party logos or trademarks, and all third-party footage and sounds must be licensed for this use.
  - **Disclosure:** the submission must disclose any pre-existing code. Frameworks, starter templates and AI coding assistants are allowed.
  - **Free tier:** the rules say Firebase AI Logic and Gemini Nano 4 can be used at no cost on the free tier.
- **No ML outside Firebase AI Logic (settled choice).** The official text says only "as long as your app's AI runs on Firebase AI Logic"; it has no explicit ban on other models. We still use none (no YAMNet, MediaPipe or TF.js), so the entry clearly qualifies, and the trigger layer (§5.1) is plain signal processing.
- **On-device model limits** (Firebase AI Logic hybrid docs, web):
  - Single-turn only.
  - Input is text, or text plus JPEG/PNG images, sent as inline data.
  - No audio or video input; no tools.
  - About 9,216 tokens maximum.
  - Structured JSON output is supported.
  - The first call may trigger a model download that takes several minutes.
- **Demo hardware:**
  - **Hub:** a Linux laptop (i7-14650HX, 31 GB RAM, RTX 4060 with 8 GB VRAM, Chrome 157), with one built-in webcam and one built-in mic. It has **26 GB of free disk** against Chrome's roughly **22 GB requirement** for Nano, so free some disk space before starting.
  - **Phone:** a Pixel 7a. It **cannot run on-device Nano**, so it is used only as a camera node and alert receiver, through Chrome on Android.
- **Time:** 13 days, one developer working with AI agents.
- **Cost:** keep it close to free. A Blaze (pay-as-you-go) plan with a budget alert is acceptable, because Cloud Functions and the default Cloud Storage bucket need it. The cloud model is used sparingly by design.
- **Platform:** a web app only (TypeScript). No native Android or iOS app.
- **Fallback hub:** the owner has a **Windows machine**. If on-device Nano does not work on the Linux laptop by the end of day 2, the hub moves to Chrome on Windows.
- **Recommended reading** (from the hackathon resources page), to be read by whoever builds the inference router:
  - "Hybrid AI prompting with Firebase AI Logic" (developer.chrome.com/docs/ai/firebase-ai-logic)
  - "Understanding hybrid inference" (firebase.blog, 2025-10)
  - the Firebase AI Logic production checklist

## §4 Approaches considered

- **A. One web app, laptop as the hub (chosen).**
  - Chrome on the laptop runs the triggers, on-device checks, cloud escalation and the dashboard.
  - Phones open the same app in camera-node mode and stream to the hub over WebRTC, with signaling through Firestore. They also receive alerts as an installed web app (PWA) with push notifications.
  - RTSP and IP cameras come in through a local go2rtc relay that turns them into WebRTC.
  - *Why chosen:* on-device inference is only possible in Chrome on the laptop. A single codebase keeps all 13 days on one product. It also targets the "best Web app" prize.
- **B. Web hub plus a native Android camera app.** It would give better background capture on the phone. Rejected: a second codebase for little gain, and the Pixel 7a cannot run Nano, so it would not qualify for the Android prize.
- **C. Android-only.** Rejected: there is no on-device model on the demo phone.

## §5 Architecture

```
 Phone (Chrome, "node" mode)          Laptop (Chrome, "hub" mode)                         Firebase
 ┌──────────────────────────┐ WebRTC  ┌────────────────────────────────────────────┐
 │ camera(s) + mic capture  │────────▶│ Sources manager (local cams/mics, WebRTC   │
 │ play-sound on command    │◀────────│   nodes, go2rtc RTSP, video-file sources)  │
 └──────────────────────────┘ (data   │            │                               │
        ▲  push (FCM)          channel)│ Trigger layer (motion diff, audio level)   │
        │                             │            ▼                               │
 Phone (Chrome PWA, "alerts")         │ Rule engine ─▶ Inference router            │
 ┌──────────────────────────┐         │        │        ├─ on-device Nano (1 frame)│
 │ event feed, ack, snapshot│         │        │        └─ cloud Gemini (audio,    │
 └──────────────────────────┘         │        │             multi-frame) ─────────┼──▶ Firebase AI Logic
        ▲                             │        ▼                                   │
        │                             │ Action executor (sound/siren, event write) │──▶ Firestore / Storage
        └──── Cloud Functions ◀───────┴────────────────────────────────────────────┘     (+ App Check, Auth)
              (notify on event, escalation sweep) ──▶ FCM
```

### §5.1 Sources and triggers (no AI)

- **Sources:**
  - local cameras and mics on the hub (`getUserMedia`, enumerating every device)
  - phone camera nodes over WebRTC
  - RTSP cameras through go2rtc (built last); stream URLs for every user through a hosted relay, see §11
  - **a video-file source**, used for demos and testing: a fire clip played as a "camera", because lighting real fires indoors is unsafe
- Each source has a user-given name and a room ("Kitchen cam").
- **Video trigger:** cheap frame differencing on downscaled frames, so a frame goes for a check only when the scene changes.
- **Video heartbeat:** each camera also gets a check every N seconds (about 20–30 s, adaptive) even with no motion. Smoke can build slowly, and a person who has fallen does not move.
- **Audio trigger:** RMS loudness spikes, plus sustained loud sound (for example over 2 s). A rolling buffer keeps the last ~5 s of audio so a clip can be sent.
- The phone cannot open its front and rear cameras at the same time in a browser. In node mode the phone picks one; a second phone or a reconnect switches it. "Multiple cameras" is covered by laptop cam + phone + RTSP + file sources.

### §5.2 Rules (built-in and custom)

Every rule has the same structure:

- `id`, `name`, `kind: builtin | custom`
- `modality: visual | audio`
- `detect`: a plain-English description of what to look or listen for. Built-ins carry a tuned prompt.
- `sources`: the cameras or mics it applies to (default: all)
- `severity: info | warning | critical`
- `actions`: any of `push`, `sound(<name or uploaded file>, on: <device that detected it | hub | all>)`, `siren`, `escalate`
- `cooldown` in seconds
- `confirmInCloud`: boolean (true for critical built-ins)
- `enabled`

**Built-in rules.** The user can turn them on or off and change their sources and actions, but cannot delete them.

| Rule | Modality | Path | Default actions |
|---|---|---|---|
| Unattended fire (smoke or flame, and nobody seen in that room for the last 2 min, configurable) | visual | device → cloud confirm | critical push, siren, escalate |
| Fire or smoke (with people present) | visual | device → cloud confirm | warning push |
| Person fallen / lying on the floor | visual | device → cloud confirm (multi-frame), "not moving" timer | critical push, escalate |
| Smoke-alarm beeping | audio | cloud | critical push |
| Baby crying | audio | cloud | warning push |
| Glass breaking / loud crash | audio | cloud | warning push |
| Someone calling for help | audio | cloud | critical push, escalate |

**"Unattended" (builder's call):**
- Every on-device check returns `personPresent`.
- The hub keeps a "last person seen" time for each room, across all cameras assigned to that room.
- A fire is unattended when nobody has been seen in that room for the configured window. With one camera in the room, that camera alone decides.
- The demo is staged with the presenter out of the room.

Unattended fire and fallen person are must-haves. Smoke alarm and baby crying are must-haves too, because they are cheap once audio-to-cloud works. Glass breaking and call for help are stretch goals. A stove-left-on rule is optional and can be added as a built-in custom-style rule if time allows.

**Custom rules.** One sentence plus actions, for example "Cat on the kitchen counter" → `sound(bark, on: detecting device)`, cooldown 30 s.
- Visual custom rules run on-device.
- Audio custom rules ("a dog barking") run in the cloud.
- Custom rules confirm in the cloud only if the user turns that on.

### §5.3 Inference router (hybrid core)

**On-device check (visual).**
- Firebase AI Logic web SDK, `InferenceMode.ONLY_ON_DEVICE` for the per-frame check.
- **All visual rules active on a camera are batched into one prompt for each frame.** The prompt sends the frame as JPEG plus a numbered list of rule descriptions, and asks for a JSON array: `{ruleId, match: bool, confidence: 0..1, personPresent: bool, note}`. This keeps Nano calls to one per frame.
- A queue with priorities: triggered frames go ahead of heartbeat frames, and frames from cameras with a recent match go first. Stale frames are dropped.
- **If Nano is unavailable** (model not downloaded, or an unsupported browser), visual checks **pause**. The app shows a banner offering "cloud vision mode". Only after the user explicitly agrees does it send frames to the cloud, and then only under a hard cap (at most 1 frame per 10 s per camera, plus a daily cap). Cloud-mode frames are counted and labelled as such. *(Builder's call, made so the privacy promise stays true.)*

**Cloud check.**
- `ONLY_IN_CLOUD`, using a Gemini Flash-class model. The exact model is the builder's call; the default is `gemini-3.5-flash-lite`.
- Used for:
  - confirming `confirmInCloud` rules with 3–5 frames from the last few seconds plus the on-device result
  - all audio rules, with a ~5 s clip from the rolling buffer
  - writing the alert text (one sentence the caregiver can understand, for example "Smoke near the stove in the Kitchen and no one is in the room")
- A cloud "no" downgrades or cancels the event and is logged as a false alarm that was avoided.

**Attribution.** Each decision is recorded with `where: device | cloud`, latency and result. The dashboard shows the counts ("312 on-device checks · 4 cloud confirmations · 0 frames uploaded without cause"). This makes the hybrid design visible to the judges.

### §5.4 Actions and alerts

- **Sound.** Built-in sounds are bark, clap, siren and chime, and the user can upload their own. The sound plays on the device that detected the event (through a WebRTC data-channel command to a phone node), on the hub, or on all devices.
- **Event record.** The hub writes an event document to Firestore: rule, source, severity, the on-device and cloud verdicts, and alert text.
  - **Snapshots go to Cloud Storage only when the user opted in to leave the home:** the rule has a `push` action (the user asked to see alerts on their phone), or the event was escalated to the cloud.
  - Sound-only events (the cat) keep their snapshot in the hub's memory and never upload it.
  - Escalated events also upload the short clip.
  - The dashboard counter reports "frames that left the home", broken down by reason. *(Builder's call.)*
- **Push.** A Cloud Function triggered when an event is created sends FCM web push to the household's **primary** members' alert devices, for `push` actions.
- **Escalation.** Members have an ordered role, `primary` or `secondary`. A scheduled Cloud Function runs every minute. It finds critical events that nobody acknowledged within 60 s (configurable) and pushes to the **secondary** members. The function runs in the cloud, so escalation still works if the hub loses power. In the demo, the secondary contact is a second Google account signed in on a second Chrome profile, or on another phone if one is available. *(Builder's call.)*
- **Acknowledgement.** The alerts view has "Seen it" and "False alarm" buttons. "False alarm" is stored, so it can feed prompt tuning later.
- **Retention.** Snapshots and clips are deleted after 7 days, using a Storage lifecycle rule or a scheduled cleanup.

### §5.5 App modes and UI

The same deployed app runs in three modes, chosen after sign-in:

- **Hub (laptop):**
  - a grid of source tiles (live preview, last verdict, on-device/cloud badge)
  - an event timeline
  - the rules editor (built-in toggles; custom rules as sentence + actions + sources)
  - the hybrid counter
  - a model status panel (Nano available / downloading / unavailable)
- **Camera node (phone):** pick a camera and mic, stream them to the hub, keep the screen awake (Wake Lock), and play sounds when the hub commands.
- **Alerts (phone, installable web app):** the event feed with snapshots and alert text, Seen / False alarm buttons, and push permission.

Pairing: a node joins the signed-in household by scanning a QR code shown on the hub, or by signing in with the same account. The builder picks one; QR is preferred for the demo.

### §5.6 Firebase services

- **Auth:** Google sign-in. One household per owner. Members are added by email, which is how the second contact joins.
- **Firestore:** households, members, sources, rules, events, WebRTC signaling, FCM tokens.
- **Storage:** snapshots and clips.
- **Functions:** push on event create, the escalation sweep, and cleanup.
- **Hosting:** the app.
- **App Check:** reCAPTCHA Enterprise on web, with a debug token in development.
- **Remote Config** (named in the rules as a supported product, so cheap credit):
  - built-in rule prompt versions
  - the cloud model name
  - trigger thresholds and heartbeat interval
  - the per-household cloud cap
  This lets prompts and thresholds be tuned without redeploying.
- **Anonymous Auth:** for the judges' "Try the demo" path (§2).
- **Firebase AI Logic:** the Gemini Developer API backend.
- Security rules limit every document to members of its household. Firestore rules are written through the `firestore-rules-author` workflow.

## §6 Settled decisions (do not reopen)

- **Fire is the main story** and the video opens with the friend's house. The cat rule is the second, lighter scene.
- **One web app, laptop hub, Chrome Nano** (approach A). No native apps.
- **Built-in plus custom rules on one engine**, with the rule structure in §5.2. Rules can trigger actions, including sounds on the detecting device.
- **No ML outside Firebase AI Logic.** Triggers are plain signal processing.
- **Escalation steps:** trigger, then on-device check, then cloud confirmation. Audio always goes to the cloud. Video goes to the cloud only on escalation.
- **The Pixel 7a is a node and alert receiver only.**
- **Video-file sources exist** for safe fire demos and repeatable testing.

## §7 External dependencies and lead time

- **Devpost registration:** done (2026-11-17). The rules have been read and are reflected in §3.
- **Optional: Google Account Quota (owner).** This gives extra model quota for 4 days and needs ID verification.
  - Sprint 2 requests close **Wed 2026-11-18 10:00 PT** (tomorrow).
  - **Sprint 3** requests close **Wed 2026-11-25 10:00 PT**, and the account arrives Fri 2026-11-27. That covers final tuning and the demo recording.
  - Requested on 2026-11-17 for **Sprint 2**. If approved, the account arrives **Thu 2026-11-19** and is valid for about 4 days (to ~2026-11-22). Schedule the heavy cloud prompt-tuning in that window, and do not depend on it for the final demo.
- **The Firebase project on the Blaze plan with a budget alert (owner, day 1).** Functions and Storage need it.
- **The reCAPTCHA Enterprise key for App Check (day 1–2).**
- **The Nano model download in Chrome (day 1).**
  - Free disk space first.
  - Check the Chrome flags or settings the current docs require on Linux.
  - Confirm on-device inference works before building on it. This is the biggest technical risk. Chrome's built-in AI lists Linux as supported.
  - **Gate:** if on-device image input does not work by the end of day 2, move the hub to the Windows machine (§3).
- **Demo footage:**
  - fire and smoke clips, licensed for reuse or self-recorded safely (for example a candle or a fireplace)
  - the cat on the counter (real, needs the cat's cooperation, so record early)
  - a staged fall
  - baby-crying audio from a free-licensed source
- **A second Google account to act as the second contact** in the escalation demo.
- **YouTube upload and Devpost write-up (days 12–13).**

## §8 Goals, non-goals, anti-goals

- **Goals:**
  - The unattended-fire alert works reliably in the demo.
  - The cat deterrent works live.
  - The hybrid design can be seen and explained.
  - The project is polished enough to win on design.
- **Non-goals:**
  - native apps. Multi-platform is "preferred" by the rules, but neither available phone can run Nano 4, so an Android app would be cloud-only and would not count as hybrid. If a judge opens the web app on a phone, it works there as a camera node and alert view.
  - iOS
  - recording / NVR
  - multiple households per user
  - 24/7 cloud streaming
  - professional monitoring or emergency-services dispatch
  - working when the hub is offline beyond on-device checks (push needs the network)
- **Anti-goals (failure even if it works):**
  - streaming continuous video to the cloud. Scoped by §11 (2026-11-29): the hosted stream relay carries only streams that are already public on the internet, never video from a home network.
  - alert spam that trains people to ignore it (cooldowns and cloud confirmation exist to prevent this)
  - any mocked AI response in the demo
  - claiming it replaces a smoke detector. The README and UI say it complements one.

## §9 Left to the builder

- The exact Gemini cloud model and the prompt wording. Tune these against a set of recorded test clips; a small harness for replaying clips is recommended.
- Frame size, frame-difference thresholds, heartbeat interval and audio thresholds.
- The UI look and component library. It must look polished, since design is a judging criterion.
- The pairing method (QR preferred).
- The Firestore data model details.
- The project name.

## §10 Winning push (amendment, 2026-11-21)

Added after a review of the Devpost site (overview, resources, updates) on 2026-11-21. Everything above still stands; this adds features aimed at the judging criteria in §1.

**What the site changed.**
- The Sprint 2 quota account is active only until **Mon 2026-11-23 midnight PT** (Devpost update "Sprint 2 quota dates have changed"). Anything that needs it runs first.
- The organizers' "free tier" project ideas use the Gemini Live API and `gemini-3.1-flash-tts-preview`. The Firebase AI Logic model list marks both "billing not required", so the judged app on `hearthguard-2026` can use them after the quota ends.
- Firebase AI Logic does not support Veo. The Live API is cloud-only (not hybrid or on-device).

### §10.1 Fall voice check-in (Gemini Live API)

- When a `person-fallen` event is cloud-confirmed, the device whose camera saw it (phone node or hub) opens a Live API session. It asks aloud, "Are you OK? Say 'I'm fine' if you don't need help", and listens for about 15 s.
- **Alerting is never slower than before (owner, 2026-11-21).** Primary contacts are pushed at once ("Fall in the Hallway, checking in…"). "I'm fine" marks the event resolved and cancels escalation. Silence, "help", or distress escalates to secondary contacts immediately, without waiting the 60 s.
- The outcome (`ok | no-answer | needs-help`) and a one-line transcript go on the event, and the alert view shows them.
- Privacy: this is check-in audio, and audio already goes to the cloud (§6). The session is opened only after a confirmed fall and is closed when the check-in ends.

### §10.2 Spoken alerts (TTS)

- A new action, `speak`, says a sentence on the detecting device, the hub, or all devices, using `gemini-3.1-flash-tts-preview`. A custom rule can speak a phrase ("Off the counter!") instead of a sound file.
- Critical alerts can be read aloud on the hub and phone ("Smoke near the stove, nobody in the Kitchen").
- Spoken audio is cached per phrase, so repeats cost nothing.

### §10.3 Text assistants with `PREFER_ON_DEVICE`

These are text-only, so they may use the SDK's automatic hybrid mode without breaking the frame-privacy rule (§5.3, which keeps frames off `PREFER_ON_DEVICE`):
- **"While you were away" digest and Ask-your-home.** Nano summarises the event log and answers questions such as "Did anything happen in the kitchen today?". It falls back to the cloud when Nano is unavailable, and the dashboard labels where the answer came from.
- **Plain-English rule writer.** The user types "tell me if the dog gets on the sofa". Nano returns a structured rule draft (detect text, sources, severity, actions) as JSON, which the user reviews in the rules editor before saving.
- On-device requests stay under the on-device token limit. A long event log is trimmed or summarised in chunks.

### §10.4 Demo footage generation (quota only)

- Before the quota ends, generate the clips the owner has not filmed (staged fall, attended fire) with a video model on the quota account. This tooling is outside the app, so it is not app AI and does not touch the "no ML outside Firebase AI Logic" rule (§6), which covers the app's runtime.
- Generated clips are listed in `assets/LICENSES.md` as synthetic test footage. The cat stays real footage.

### §10.5 Evidence and the judge's path

- **Accuracy report.** The P32 harness results (precision and recall per rule, on-device vs cloud, cloud calls avoided) go in the README and the Devpost text.
- **Judge path.** The demo household opens with a short guided tour. Before submission, the hosted URL is checked on a fresh Chrome profile with Nano and without it.

## §11 Stream URLs for every user (amendment, 2026-11-29)

Found on the deployed site on 2026-11-29: every RTSP or RTMP source showed "go2rtc is not running at http://localhost:1984", because Stream URLs (P17, P71) worked only when the owner ran `tools/go2rtc/run.sh` on the hub's laptop. A regular user of the website could not use them, and should not have to install anything. The owner chose a hosted relay. This reverses P17's non-goal "deploying go2rtc anywhere" and P71's "No cloud relay", for public streams only.

- **One field, the hub picks the path.** The user pastes a URL; the word go2rtc never appears in the main flow.
  1. HLS or MP4 that allows CORS plays directly in Chrome (as P71).
  2. A public URL goes through the **hosted relay**: go2rtc on a small Compute Engine VM (`hearthguard-relay`) in `hearthguard-2026`, delivering video to the browser over WebRTC as the local relay does (P86 spec; the owner picked a VM over Cloud Run on 2026-11-29). The hub's triggers, rules and router treat it like every other source.
  3. A private-network URL (`10.x`, `172.16-31.x`, `192.168.x`, `*.local`, loopback, link-local) uses a local go2rtc on `localhost:1984` if one is running. Otherwise the hub says, in plain words, that the camera is only reachable inside the home and suggests a phone as a camera.
- **Privacy.** The relay carries only streams already public on the internet, so the promise "video from the home leaves it only for escalated events" (§5.3, §8) still holds: home-network cameras never go through it. The relay is a pass-through: no recording, no stored or logged URLs. Stream URLs stay in browser storage, never in Firestore (P71).
- **Abuse and cost.** Only signed-in or demo users (a Firebase ID token is checked) may open a relay stream; one live stream per camera, up to 3 cameras per user and 3 per client address, 20 in total, with no daily or session limit (owner, 2026-11-29); the relay refuses private, loopback and metadata addresses so it cannot reach Google's or our own network; a low `max-instances` and the existing budget alert cap cost.
- **Not in scope:** reaching cameras behind a home router from the cloud (that needs a box in the home), recording, and transcoding beyond what the browser needs.


## §12 Repositioning and voiced showcases (amendment, 2026-11-30)

Chosen by the owner on 2026-11-30 through `/superbrainstorming`. It reverses the 2026-11-17 settled decision "Fire is the main story" (§6).

- **Audience.** Hearthguard is no longer pitched only as a private home monitor for a household caregiver. It is a private AI camera for any place a person cares about, built from phones and a laptop they already own, which watches for what they describe in plain English. Home safety (fire, falls, a crying baby, the cat on the counter) is one use among others the demo picker already shows: the beach (dangerous waves), fields and wildlife, wildfire smoke, flooding, a classroom.
- **Lead story.** Custom rules lead: "turn any phone into a camera and tell it what to watch for". The friend's-house fire is no longer the opener.
- **Kept.** The name Hearthguard, the lantern mark, the calm-until-it-matters personality, the hybrid on-device/cloud mechanism and the privacy promise (§5.3, §8). Built-in home rules stay in the product.
- **Wording and UI.** PRODUCT.md, `docs/design/brief.md` (audience), the first screen, the demo picker, the hub and the household screens, and the README pitch are reworded through Impeccable. The UI changes only where the new wording needs it.
- **Demo video (replaces P19's script).** Three showcases, screen recorded by Claude and narrated afterwards by an AI voice (Gemini TTS, amended 2026-11-30: the owner has no time to record) from a timed transcript, plus a short intro and an end card:
  1. An Android phone (the Pixel 9 emulator, its camera fed the owner's rubber-duck video, recorded by the owner) joins as a camera. A new rule is made from the live caption suggestion (P85), e.g. the rubber duck. A trivial condition such as "a person in a black shirt" is the fallback.
  2. Dangerous waves alert while calm waves stay quiet under the same rule (P87's waves pair).
  3. The cat on the kitchen counter, with the bark played on the device that saw it.
- Fire, fall and escalation are no longer required video beats. They may appear briefly if time allows.
