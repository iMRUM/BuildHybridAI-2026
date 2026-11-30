# P101 — On-device checks always answer every question (design)

Item: `docs/queue/items/P101-on-device-check-failures-with-many-demo.md`. Approved by the owner 2026-11-30.

## Intent

In P38's hosted run with Gemini Nano and 7 demo cameras, "How it decided" showed 3 of 18 on-device checks as "Check failed". A judge who opens the details sees failures, and each failure is a question nobody checked on that frame. Goal: those failures go to 0.

## Cause (found 2026-11-30)

Diagnostic run: local hub (emulators) in the owner's Chrome with Nano, the same 7 demo cameras as P38. `LanguageModel.create` was wrapped in the page to log every raw Nano reply, and temporary `console.warn` lines in `router.ts` logged the router's recorded reason.

- 58 Nano checks, 0 thrown errors, 0 non-JSON replies.
- 2 replies ended the `answers` list early:
  - Beach camera, 3 questions, 1957 ms: `{"answers": [{"q": 1, "match": false, "confidence": 0.0, "note": "No fire or smoke visible in this frame."}], "peopleVisible": 0}`. Router: `unanswered: q2, q3`, no match, so outcome `failed` ("Check failed").
  - Den camera, 2 questions, 3104 ms: answered q1 only (a fire match), router `unanswered: q2`. It counted as a match, but the fall question went unchecked.
- The fast failures (1.8-1.9 s in P38) match this pattern, not the 30 s timeout or load.
- `DEVICE_JSON_SCHEMA` puts no length on `answers`, so a one-item list satisfies Nano's constrained decoding.
- An earlier hosted run (33 checks, 0 failures) also showed a reply that repeated a question (`q1, q2, q3, q1`).

Test: with a schema of `minItems: 4, maxItems: 4` and a prompt holding one question, Nano returned exactly 4 answers, 3 of 3 times. Chrome enforces the array length.

## Approaches

- **A. Pin the answer count in Nano's schema (chosen).** Exactly N answers, `q` in 1..N. No extra calls. Tested to work.
- B. Re-ask the skipped questions with a second Nano call. Rejected: adds 2-4 s on the single Nano slot that all cameras share.
- C. Only explain it with a clearer label. Rejected: the skipped question stays unchecked.

The owner also decided: no new label in "How it decided". With A there is no partial reply left to explain. "Check failed" stays for real errors.

## Design

- `web/src/inference/router/devicePrompt.ts`: `deviceJsonSchema(n)` returns the device schema with `answers.minItems = answers.maxItems = n` and `q` an integer with `minimum: 1, maximum: n`. `DEVICE_JSON_SCHEMA` stays for any other user, or becomes `deviceJsonSchema` without a count.
- `web/src/inference/router/deviceModel.ts`: `onDeviceRunner` keeps one `getGenerativeModel` per question count (the Firebase SDK reads `onDeviceParams.promptOptions.responseConstraint` from the model, `@firebase/ai` 3.1.0). The runner gets the question count from the router (a new optional `questions` count on the runner args). `check()` in `router.ts` passes it.
- `parseDeviceReply`: when `answers` has exactly as many valid items as there are questions but some `q` repeats so a question is left unanswered, read the answers by position (item i answers question i+1, since the prompt numbers questions in order). Otherwise unchanged.
- Cloud vision (`cloudVisionRunner`, `deviceCloudSchema`) is unchanged. The scene runner (P85) is unchanged.
- `DEVICE_PROMPT_VERSION` stays (the prompt text does not change).

## Not in scope

- New details-panel copy.
- The cloud-vision schema.
- The Nano latency under 7 cameras (2.7-11 s per check seen).

## Done when

- Unit tests: the schema builder, the per-count model choice in the runner, and the position fallback, each written to fail first. Full `cd web && npm test` and `npm run build` pass.
- A local run with Nano and the same 7 demo cameras for at least 50 on-device checks shows 0 `unanswered` and 0 "Check failed", logged in the item with counts. The hosted check follows the deploy from master after landing.
- The temporary diagnostic lines are not committed.

## Chain instructions

- When it reaches `superpowers:finishing-a-development-branch`, run `/pick done P101` first, which closes the item and then finishes the branch.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
