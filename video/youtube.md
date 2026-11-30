# YouTube upload (P132)

Upload `video/out/hearthguard-demo.mp4` as **Public** (fallback: `video/out/fallback/hearthguard-demo-fallback.mp4`). Not made for kids. Category: Science & Technology.

## Title

Hearthguard: a private AI camera from the phones you own (Gemini Nano + Firebase AI Logic)

## Description

Hearthguard turns the phones and the laptop you already own into a private AI camera. You tell it, in plain English, what to watch for: a rubber duck on the floor, the cat on the kitchen counter, dangerous waves at the beach.

How it uses Firebase AI Logic (hybrid inference):
• Gemini Nano checks a frame on the laptop first: private, free and offline.
• Only when a rule probably matches does a single frame go to Gemini in the cloud, to confirm.
• Without Nano, every check goes to the cloud. The demo shows both modes side by side.
• Rules are plain English, drafted by Gemini on the laptop. Actions (a bark, a push to your phone) run on the device that saw it.
• Every decision shows where it ran and how many frames left your devices.

Try it (no login): https://hearthguard-2026.web.app → Try the demo
Code (Apache-2.0): https://github.com/iMRUM/BuildHybridAI-2026

Built for #BuildHybridAI 2026 with Firebase AI Logic, Firestore, Cloud Functions, App Check, Remote Config and Firebase Hosting.

Media note: every app shot is a real screen recording of the app (the duck showcase on the local build of the submission code, the cat and waves on the hosted demo). The rubber-duck clip was filmed by the author; the other camera clips are public-domain or synthetic (Veo). Music (Lyria) and the narration voice (Gemini TTS) are AI-generated. Waiting time is cut.

0:00 Hearthguard in one line
0:17 Use your spare phone: cloud only vs hybrid
1:15 Cat on the counter, no login
1:43 Dangerous vs calm waves
2:13 Try the demo
