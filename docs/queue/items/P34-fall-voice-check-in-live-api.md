# P34 — Fall voice check-in (Live API)

Status lives in the index (`../README.md`), not here.

## Why

A fall alert alone tells a caregiver something happened but not whether the person is OK. A spoken check-in on the device that saw the fall answers that in 15 s, and escalates at once when nobody answers. It is the most specific Potential Impact story we can add, and it uses the Live API that the organizers highlight.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §10.1 (fall voice check-in)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4 (escalation, acknowledgement)
- `web/src/inference/router/` (where `person-fallen` is cloud-confirmed)
- `functions/` (the escalation sweep, from P13)
- Firebase AI Logic docs: Live API for web (`gemini-3.1-flash-live-preview`, billing not required)

## Decided

- Owner, 2026-11-21: alert now, the check-in refines. Primary contacts are pushed at once. "I'm fine" resolves the event and cancels escalation; silence or "help" escalates to secondary immediately.
- Live API runs in the cloud only; the session opens only after a confirmed fall.

## Open question

Which device runs the session when the fall is seen by a phone node (the node itself, or the hub through the node's audio)? How is the answer classified (Live API function calling, or a transcript check)? How does an immediate escalation reach the Functions sweep?

## Done when

- On the hub camera and on the Pixel 7a node, a confirmed fall makes that device speak the check-in and listen.
- "I'm fine" sets the event outcome to `ok` and no secondary push follows. Silence for 15 s, or "help", pushes secondary contacts within 10 s, without waiting 60 s.
- The alert view shows the outcome and a one-line transcript.
- Tests cover the three outcomes, and it is verified on the hosted app with the emulators or the real project.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` after a review of the Devpost site (spec §10).
- 2026-11-21: done. Spec `docs/superpowers/specs/2026-11-21-p34-fall-voice-check-in-design.md` (amended: record and classify with cloud Gemini through Firebase AI Logic, no Live API, which can't run with App Check enforced on the web); plan `docs/superpowers/plans/2026-11-21-p34-fall-voice-check-in.md`.
  - Merged master (P41/P42) into the branch: conflicts in `NodeScreen.tsx`, `HubScreen.tsx` and `AlertDetail.tsx`, resolved by keeping both sides. Deployed hosting and rules to `hearthguard-2026` (functions unchanged, already live).
  - Live test on the emulators (`hub.test@example.com` on both devices, dev server via `adb reverse`), hub on the laptop and a Galaxy A7 (SM-A720F, Android 8, Chrome 101) as the node, falls from the debug panel's "Simulate a fall":
    - Galaxy, "I'm fine": `ok`, heard "I'm fine, I'm fine, I'm fine. I'm fine.", 16.6 s after the fall, no escalation. "I'm okay": `ok`.
    - Galaxy, "Help, I can't get up": `needs-help`, `escalatedAt` 0.0 s after the check-in write (about 17 s after the fall).
    - Galaxy, silence: `no-answer`, `escalatedAt` 0.0 s after the write.
    - Hub laptop camera, "I'm fine": `ok`, heard "I'm fine. I'm fine.", no escalation. Silence: `no-answer`, escalated 0.1 s after. An unclear reply heard as "shiamo te": `needs-help` (fail safe), escalated 0.0 s after.
    - The alert view shows "Check-in: says they're OK" / "asked for help" with the heard line.
  - Two bugs found on the Galaxy and fixed: (1) a second `getUserMedia` while the node's camera stream holds the mic gives a silent track and MediaRecorder wrote 0 bytes, so every check-in there was `no-answer (nothing recorded)`. The node now records the raw mic and a clone of its live mic track at once, and keeps the raw clip when it has data (`recordReply`). (2) Firebase AI Logic 3.1.0 calls `AbortSignal.any` (Chrome 116+) on every request: `web/src/polyfills.ts`.
  - Not tested: the Pixel 7a (the owner chose the Galaxy). Google sign-in on the Galaxy against the hosted app fails: Chrome there is signed in to another account and intercepts the OAuth popup into its account settings. Incognito avoids it.
  - Tests: `npm --prefix web test` 1277 passed; `npm --prefix web run test:rules` 158 passed; `npm --prefix functions test` 86 passed; `npm --prefix functions run test:emulator` 76 passed; `npm --prefix web run build` clean.
  - Session: `claude --resume 55c38c7e-fea5-4ecd-9a3e-09f4e3a3f4b9`.
