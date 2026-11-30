# P125 local check (2026-11-30)

Local build (Vite dev on :5179) against the Firebase emulators (auth, firestore, storage). Headless Chromium through Playwright, no Gemini Nano, a fake camera injected with an init script (a canvas stream, `enumerateDevices` listing one `videoinput`). Guest session through "Try the demo".

## Picker (`/demo/cameras`)

- With a camera: "Start here" lists This device's camera (unticked), Dangerous waves, Calm waves, Cat on the counter; the three clips are ticked ("Start with 3 cameras"). No `getUserMedia` call on load.
- Without Nano: the line "This browser has no on-device AI, so pictures are checked in the cloud: 10 frames a day for the demo clips, 10 for your camera." shows under the heading; the card's tag reads "Cloud-checked · 10 frames a day".
- Ticking: "Allow camera access in the browser prompt" over the poster, the card wears the lamplight border, Start is disabled and the bar says "Waiting for camera access…". Granted: live preview, ticked, "Start with 4 cameras". Blocked: unticked, "Camera blocked. Allow it from the icon in the address bar, then tap here again." over the poster; the row keeps its height.
- 390x844: no sideways scroll (scrollWidth 390); the own card spans the full width.
- Without a camera (unit tests; the headless browser reports a fake camera by default): no own-camera text, heading or card.

## Hub (`/hub`)

- Start with the own camera ticked: `hearthguard.sourceBindings` holds `{"demo-own-camera":{"videoDeviceId":"fake-cam"}}`, and the hub shows a live "Your room" tile (the fake camera's moving square) watched by Person fallen, Unattended fire and Fire, people present.
- Guest budgets: with `hearthguard.guestCloudCaps` seeded at `{clips: 10, own: 9}` and cloud vision consented, the clip cameras sent nothing more while the own camera sent exactly one frame (own 9 → 10). The banner then read "All of today's demo cloud frames are used up (10 for the clips, 10 for your camera). Cloud checks resume at midnight."
- Found and fixed during this check: the Nano banner told every guest "These cameras are bundled demo clips, not your camera", which is false once their own camera is on the hub.

## Tests

`cd web && npm test`: 189 files, 2808 passed, 1 expected fail. `npx tsc --noEmit`: clean. `npm run build`: built.

Hosted verification happens after the branch lands on `master` (deploy from master only): `docs/evidence/p125/hosted.md`.
