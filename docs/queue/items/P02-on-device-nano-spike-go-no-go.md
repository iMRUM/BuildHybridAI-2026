# P02 — On-device Nano spike (go/no-go)

Status lives in the index (`../README.md`), not here.

## Why

This is the biggest technical risk in the project. If on-device inference with image input does not work on the hub, there is no hybrid story. It must be settled by the end of day 2 (2026-11-19).

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 (on-device limits, demo hardware, fallback hub)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.3 (inference router)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §7 (Nano download, gate)
- Chrome doc: developer.chrome.com/docs/ai/firebase-ai-logic
- Firebase docs: firebase.google.com/docs/ai-logic/hybrid/web/get-started

## Decided

- Throwaway spike. Its code is not kept in the app.
- Hub: Linux laptop with Chrome 157; fallback is Chrome on the owner's Windows machine.
- Disk: Chrome needs about 22 GB free; the laptop had 26 GB on 2026-11-17.

## Open question

Does Firebase AI Logic `ONLY_ON_DEVICE` accept a webcam JPEG with a JSON-schema response on this laptop? How long does each call take, and how good are the answers for fire, a person, and a cat?

## Done when

- A recorded run (screenshot or log in the item Log) shows Nano answering about a live webcam frame with valid JSON, through Firebase AI Logic.
- Measured latency is logged: cold call, warm median, and p95.
- A short note covers quality on sample frames (fire, person present, cat on counter), plus any Chrome flags or setup needed.
- Or, if it fails: a documented switch to the Windows hub, with the same measurements taken there.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
