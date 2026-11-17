# P08 — On-device router and hybrid loop

Status lives in the index (`../README.md`), not here.

## Why

This is the core of the Technological Implementation score: the escalation from trigger to on-device check to cloud confirmation, made visible.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.3 (inference router, attribution)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (rules)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1 (why hybrid)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §8 (anti-goals)

## Decided

- Every active visual rule on a camera is batched into one Nano prompt per frame, returning a JSON array that includes `personPresent`.
- A priority queue puts triggered frames ahead of heartbeat frames and drops stale ones.
- Without Nano, visual checks pause; cloud vision mode needs explicit consent and runs under a hard cap.

## Open question

What are the batched prompt and schema? What are the queue policy and concurrency? How are decisions attributed and counted?

## Done when

- Phase B milestone: a fire video-file source with nobody in frame makes "unattended fire" match on-device, get confirmed in the cloud (P06), and produce a critical event in Firestore.
- The same clip with a person present yields the non-unattended fire rule.
- The on-device and cloud decision counters, with latency, are exposed to the UI.
- With Nano disabled, the pause banner and consent flow work, and the cap holds.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
