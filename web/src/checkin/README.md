# checkin (P34)

Voice check-in after a confirmed `person-fallen` event. Spec: `docs/superpowers/specs/2026-11-21-p34-fall-voice-check-in-design.md`, including its amendment.

- `session.ts`: `runCheckin(io)` speaks the question, records about 10 s, and has the reply classified. It never rejects. Outcomes: `ok`, `needs-help`, or `no-answer` (silence, nothing recorded, the cap, or any failure).
- `cloudCheckin.ts`: `firebaseCheckinIO()`. The browser's `speechSynthesis` and `MediaRecorder`, and one `generateContent` call through Firebase AI Logic (the verifier's cloud model, JSON `{ outcome, heard }`).
- `dispatch.ts`: the hub runs it on the device that saw the fall. That's locally for hub sources, or a `check-in` command to a phone node (`nodeHandler.ts`). It writes `event.checkin` once. A source with no speaker (RTSP) gets no check-in.
- `simulate.ts`: the `?debug=actions` "Simulate a fall" button.

The Functions trigger (`functions/src/onEvent.ts`) pushes secondaries at once on `no-answer` or `needs-help`. `ok` stops escalation.

Why not the Live API: on the web, `@firebase/ai` 3.1.0 sends no App Check token on the Live WebSocket, so with App Check enforced the server refuses it ([firebase-js-sdk #10018](https://github.com/firebase/firebase-js-sdk/issues/10018)).
