# P44 — Request Sprint 3 quota

Status lives in the index (`../README.md`), not here.

## Why

The Sprint 2 quota project ends Mon 2026-11-23 23:59 PT. A Sprint 3 quota keeps a free lab for tuning, rehearsals and the demo period. Without it, every heavy cloud run after Monday is billed to the owner.

## Sources

- `docs/firebase.md` "Quota project"
- `docs/queue/knowledge-log.md`, entry 2026-11-21 "Sprint 2 quota project"

## Decided

- Quota project `fbailogic26vrt-3058` is free only until Mon 2026-11-23 23:59 PT; nothing may run on it after that (billed). The judged app stays on `hearthguard-2026`.
- The owner sends the request (it goes from their Devpost account). The session that picks this item prepares what is needed, asks the owner to send it, then marks the item `waiting`.
- The new account's address and password never go in the repo.

## Open question

Where and how is Sprint 3 requested, and what must the request contain?

## Done when

- The request has been sent before 2026-11-25 10:00 PT (confirmed by the owner), and the item is `waiting`.
- When the account arrives: the `QUOTA` config in `docs/firebase.md` is updated to point at the new project, and a harness smoke run passes on it.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` (quota push: more eval cases, best results at the lowest price, before the quota ends Mon 2026-11-23 23:59 PT).
- 2026-11-22: owner confirmed the Sprint 3 request was sent; waiting for the account. Next: when it arrives, point QUOTA in docs/firebase.md at the new project and run a harness smoke run on it.
- 2026-11-24: owner confirmed again that the Sprint 3 request is sent; still waiting for the account. P77's cloud re-score of P70's birdsong clips waits on it.
- 2026-11-27: Sprint 3 account arrived (project `fb-ailogic26vrt-3323`, free until Sun 2026-11-30 14:00 PT). Signed in on laptop and Pi (gcloud config `hearthguard-quota`). Firebase cannot be added (Editor without setIamPolicy; 403 in API, CLI and console), so the quota is Vertex AI only: Veo and Gemini verified; first use, the `cat-counter` demo clip (commit 5bbb55e). The "harness smoke run on it" in *Done when* is impossible without Firebase; owner chose Vertex-only use. `docs/firebase.md` "Quota project (Sprint 3, Vertex AI only)".
