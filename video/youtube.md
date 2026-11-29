# YouTube upload (P19)

Upload `video/out/hearthguard-demo.mp4` as **Public**. Add `video/out/hearthguard-demo.srt` under Subtitles → English.

## Title

Hearthguard: a private home monitor with Gemini Nano on-device and Gemini in the cloud

## Description

A friend of mine lost their home to a fire that started while nobody was in the room. Hearthguard turns a laptop and the phones you already own into a private home monitor that notices an unattended fire, a fall, a crying baby, or anything you describe in plain English, and tells the right people.

How it uses Firebase AI Logic (hybrid inference):
• Cheap signal triggers (motion, a regular heartbeat check, loudness and the smoke-alarm beep pattern) run with no AI at all.
• Gemini Nano checks one frame on the laptop first: free, private, offline.
• Only when something is probably wrong does one frame (or a short sound clip) go to Gemini in the cloud to confirm.
• Alerts go to your phone, then escalate to a backup contact if nobody answers. After a fall, the device that saw it asks "Are you OK?" and tells the backup at once if there is no answer.
• Rules are plain English: Gemini Nano turns a sentence into a rule, and the action (a bark, a spoken phrase, a push) runs on the device that saw it.
• Every decision shows where it ran, and how many frames ever left the home.

Try it (no login): https://hearthguard-2026.web.app → Try the demo
Code (Apache-2.0): https://github.com/iMRUM/BuildHybridAI-2026

Built for #BuildHybridAI 2026 with Firebase AI Logic, Firestore, Cloud Functions, App Check, Remote Config and Firebase Hosting.

Media note: every app shot is a real recording of the hosted app. The camera clips the app watches are public-domain or synthetic test footage (generated with Veo); the b-roll, music and narration voice are AI-generated (Veo, Lyria, Gemini TTS). Waiting time is cut, and each cut is labelled on screen.

## Chapters (paste at the end of the description)

0:00 Why: a friend's house fire
0:22 Hearthguard in one line
0:38 Unattended fire: Nano, then the cloud, then the backup
1:12 A rule in plain English: the cat and the bark
1:45 A fall: "Are you OK?"
2:18 Where every decision ran
2:40 Try it, no login
