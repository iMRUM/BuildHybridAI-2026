# P125 hosted check (2026-11-30)

Deployed `hosting` from `master` at `c23b36f` (P125 merged after P118). Remote Config was not deployed (docs/firebase.md: never deploy the template); the guest budgets use the code defaults, 10 and 10, until `cloud_guest_clip_frames` / `cloud_guest_own_frames` are set in the console.

Live bundle at https://hearthguard-2026.web.app holds both items: "This device's camera" and `cloud_guest_clip_frames` (P125), "Send a test email" (P118).

Run: headless Chromium (no Gemini Nano) against the hosted app, real anonymous sign-in and real Firestore rules, a fake camera injected with an init script. No cloud-vision consent was given, so no frames were sent.

- "Try the demo" → `/demo/cameras`. Groups: Start here, At home, Sounds, Science & outdoors. "Start with 3 cameras" (waves, calm waves, cat ticked).
- No-Nano line: "This browser has no on-device AI, so pictures are checked in the cloud: 10 frames a day for the demo clips, 10 for your camera."
- Ticking "This device's camera" → pressed; "Start with 4 cameras" → `/hub` with a live "Your room" tile; the binding `{"demo-own-camera":{"videoDeviceId":"fake-cam"}}` is saved in this browser.
- No console errors.

Not covered by this run: a real camera, a phone, and a Chrome with Nano (the tag then reads "On-device"). The owner can repeat the flow on the laptop and the Pixel.
