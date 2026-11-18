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

### 2026-11-18: done

- **Spec:** `docs/superpowers/specs/2026-11-18-p08-on-device-router-and-hybrid-loop-design.md`. **Plan:** `docs/superpowers/plans/2026-11-18-p08-on-device-router-and-hybrid-loop.md`. Session `1f031ae0-6c44-4255-a25a-ca16c0c5c9ab` (resume with `claude --resume 1f031ae0-6c44-4255-a25a-ca16c0c5c9ab`).
- **Changed:** `web/src/inference/router/`: batched on-device prompt (v2), priority queue with aging, decisions (presence, fire, stillness, cooldown), audio routing with the smoke-alarm T3/T4 hold, cloud caps and consent, stats and decision log, `createRouter`, `createFirebaseRouter`, UI pieces (`NanoPauseBanner`, `CloudVisionConsent`, `HybridCounter`, hooks, `acquireHubLock`) and `/debug/router`. `web/src/rules/eventsRepo.ts` gained `failOpenEvent`; `web/src/App.tsx` one route; emulator tests in `web/test/`. Usage: `web/src/inference/router/README.md`.
- **Tests:** `npm --prefix web test` → 42 files, 341 passed. `npm --prefix web run test:rules` → 3 files, 74 passed (run after Task 7; rules unchanged since). `npm --prefix web run build` clean.
- **Live verification** (Firestore/Auth emulators, Chrome 157 with Nano available, App Check token `p08-dev`, `assets/demo/fire-unattended.mp4` as a URL file source in "Kitchen", window 30 s):
  - **DW1:** on-device fire match (0.98–0.99) with nobody seen → `unattended-fire` pending → cloud confirmed (confidence 1.0, 6.5 s) → Firestore event `critical`, `confirmed`, `unattended: true`, cloud alert text "A large fire is burning in the Kitchen and no one is in the room".
  - **DW2:** laptop webcam added in "Kitchen" with the owner in view (`peopleVisible` ≥ 1) → `fire-attended` (warning), cloud confirmed with 4 frames; ~60 s rerun with no false unattended.
  - **DW3:** `/debug/router` shows "N on-device checks · M cloud confirmations · K frames uploaded, all with cause" plus median/p95 latency (on-device ~3.6–3.8 s warm, 9.9 s cold; cloud 3.6–6.5 s) and the decision log.
  - **DW4:** `?nano=off` → banner, frames logged `paused`; consent dialog → cloud vision sent 1 frame per ≥ 10 s per camera, the rest `capped`; Turn off works.
  - Not run live: the smoke-alarm T3 hold (unit-tested only).
- **Live bugs found and fixed (with tests):** v1 `personPresent` said a person was in the empty fire clip on 3 of 4 frames → prompt v2 counts `peopleVisible` (0 on 4/4); hub lock refused itself under React StrictMode → waits up to 2 s; confirmation frames read after the Nano check (1 frame) → captured at enqueue (4–5); a busy fire camera starved the presence webcam and wrote a false critical unattended fire → queue aging from first enqueue.
- **Final review** (fresh reviewer): ready with fixes; fixed queue aging (from first enqueue), unanswered questions (failed check, never "no"), and stuck pending events (confirm exception fails open). Deferred minors are in the knowledge log.
