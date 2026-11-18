# P11 — Phone camera node

Status lives in the index (`../README.md`), not here.

## Why

Multiple cameras, and the cat scene: the Pixel 7a becomes a camera and mic in the kitchen.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.1 (sources; phone single-camera note)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.5 (camera node mode, pairing)

## Decided

- WebRTC with Firestore signaling; QR pairing preferred.
- The phone picks one camera at a time.

## Open question

What are the pairing and reconnect flow and the signaling schema? Is TURN needed on the home network?

## Done when

- The Pixel 7a pairs by scanning a QR code from the hub and appears there as a named source that goes through the same triggers and rules.
- Wake lock keeps it streaming for 30 minutes; it reconnects after a network blip.
- A data channel carries hub-to-node commands (tested with a ping).

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-18 note: P21 makes sign-in return to the deep link it came from (path + query). If P11 is picked before P21 is done, the QR join link lands on `/` after sign-in; either do P21 first or handle it here and tell P21.
