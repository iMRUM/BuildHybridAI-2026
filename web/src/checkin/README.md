# checkin (P34)

Voice check-in after a confirmed `person-fallen` event. Spec: `docs/superpowers/specs/2026-11-21-p34-fall-voice-check-in-design.md`.

- `session.ts`: `runCheckin(port)` runs one check-in and never rejects. Outcomes: `ok`, `needs-help`, or `no-answer` (silence, the cap, or any failure).
- `liveCheckin.ts`: `firebaseLivePort()`, the Firebase AI Logic Live API (`gemini-3.1-flash-live-preview`) with a `report_checkin` tool.
- `dispatch.ts`: the hub runs it on the device that saw the fall: locally for hub sources, or as a `check-in` command to a phone node (`nodeHandler.ts`). It writes `event.checkin` once.

The Functions trigger (`functions/src/onEvent.ts`) pushes secondaries at once on `no-answer` or `needs-help`. `ok` stops escalation.
