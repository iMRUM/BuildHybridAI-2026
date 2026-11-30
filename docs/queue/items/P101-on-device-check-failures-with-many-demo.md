# P101 — On-device check failures with many demo cameras

Status lives in the index (`../README.md`), not here.

## Why

In P38's hosted check with Gemini Nano and 7 demo cameras, "How it decided" listed 3 of 18 on-device checks as "Check failed" (Kitchen, North beach). Every rule still fired, but a judge who opens the details sees failures, and a failed check is a missed chance to catch an event on the laptop.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.3 (inference router)
- `docs/queue/items/P38-judge-path-tour-and-fresh-profile-check.md` (Log, 2026-11-29, "With Nano")
- `docs/evidence/p38/hosted-nano-2-all-fired-details.jpg`
- `web/src/inference/router/`

## Decided

Owner approved adding it (2026-11-29), from P38's close-out.

## Open question

Why do the checks fail: Nano session timeouts, too many concurrent prompts, image size, or something else? Fix it, or explain it in the details panel if it is expected under load?

## Done when

- The cause is found and recorded (with the error the router saw).
- With Nano and 7 demo cameras on the hosted hub, failed on-device checks are 0, or rare and explained in "How it decided", with the run logged.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added from P38's close-out, owner approved.
- 2026-11-30: done (session `850d5746-4fd4-4ca9-82f7-7fdd08129d36`).
  - **Cause (the error the router saw):** Nano sometimes ends its JSON `answers` list early. The router records `unanswered: q2, q3`, and with no match the outcome is `failed` ("Check failed").
    - Local run (emulators, owner's Chrome with Nano, the P38 7 cameras): 58 checks, 2 short replies. Beach camera, 3 questions, 1957 ms: `{"answers": [{"q": 1, "match": false, "confidence": 0.0, "note": "No fire or smoke visible in this frame."}], "peopleVisible": 0}`. Den camera, 2 questions, 3104 ms, answered q1 only (a fire match, so it counted, but the fall question went unchecked).
    - No thrown errors, no bad JSON, no timeouts in that run. `DEVICE_JSON_SCHEMA` had no length on `answers`.
    - Hosted run before that (33 checks) showed no failure but one reply that repeated a question (`q1, q2, q3, q1`). It was cut short when another session reset the shared demo household.
  - **Fix:**
    - `deviceJsonSchema(n)` pins `answers` to exactly n items, with `q` from 1 to n. Chrome enforces it: asked 1 question with `minItems: 4`, Nano returned 4 answers, 3 of 3 times.
    - `onDeviceRunner` keeps one model per question count, because `@firebase/ai` 3.1.0 reads `responseConstraint` from the model. `router.check()` and "Test this rule" pass the count.
    - `parseDeviceReply` reads answers by position only when the reply has exactly n items, all well formed, a repeated or out-of-range `q`, and every unique label already at its own position. A reply whose labels contradict the positions keeps its labels (review fix: position would have moved a fire match onto "person fallen").
    - Unchanged: `DEVICE_JSON_SCHEMA`, `DEVICE_PROMPT_VERSION`, cloud vision, the scene runner, the details-panel copy (owner: no new label).
  - **Verified:**
    - Live, local hub with the fix and the same 7 cameras, 62 on-device checks (29 with 2 questions, 33 with 3): every reply had exactly n answers and `maxItems` = n, 0 `unanswered`, 0 repeated `q`, 0 parse errors.
    - 1 check timed out at 30 s (Beach camera) while Nano ran 4-26 s per check on a loaded laptop. That is a different cause; see new work.
    - A/B on one frame with the hub stopped: uncounted 6.1-10.1 s, 1 of 4 replies short (1 answer of 3); counted 5.7-12.9 s, 4 of 4 complete. The counted schema does not slow Nano.
    - The hosted check (*Done when*, second bullet) waits for the deploy from master after landing, as the approved spec says.
  - **Tests:** `cd web && npm test`: 182 files, 2558 passed, plus 1 expected fail. `npm run build`: ok.
  - **Review:** fresh reviewer (opus) found 0 Critical, 1 Important (fixed), 4 Minor. Two Minors were re-graded Important and fixed (a dropped malformed item could still be position-mapped; "Test this rule" used the uncounted model). Each fix has a test that failed first.
    - Deferred minors: each cached per-count model keeps one Nano session alive for the page's lifetime (bounded by the largest question count); the router test does not assert that cloud vision also receives `questions` (ignored there).
  - **Rulings:**
    - A P79 router test sits near its 5 s timeout under load (4.7 s before this change, 4.9 s after); left alone.
    - The 30 s timeout is not P101's cause and not caused by the counted schema; recorded as new work instead of raising `DEVICE_TIMEOUT_MS` here.
    - A repeated `q` is read by position only when the labels agree with the positions.
  - Spec: `docs/superpowers/specs/2026-11-30-p101-nano-answer-count-design.md`. Plan: `docs/superpowers/plans/2026-11-30-p101-nano-answer-count.md`.
  - 2026-11-30 (landing, session `0ff5fdb5-3ef6-4a32-bb7e-813316a5e36a`): merged master (P97) in, knowledge-log conflict kept both entries. `cd web && npm test`: 183 files, 2561 passed, plus 1 expected fail. `npm run build`: ok.
