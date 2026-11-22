# P50 — Judge-session cost model and caps

Status lives in the index (`../README.md`), not here.

## Why

After Monday, every judge's click on `hearthguard-2026.web.app` is billed, until 2026-12-16. Measured cost per judge session and per household day sets caps that never block a judge but stop runaway spend.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 (cost), §5.3 (caps), §10.5
- `docs/firebase.md` "Quota project"
- `web/src/inference/router/cap.ts`
- `tools/harness/src/pricing.ts`

## Decided

- Owner, 2026-11-21: approved.
- Quota project `fbailogic26vrt-3058` is free only until Mon 2026-11-23 23:59 PT; nothing may run on it after that (billed). The judged app stays on `hearthguard-2026`.
- Measurement uses a quota build (`build:quota`, hosting only; never functions on the quota).
- Code in `web/src/inference/router` changes only after P34 releases it; until then cap changes are recommendations.

## Open question

What is a realistic judge session (which clips, how long, which assistants), and what does it cost in calls and tokens, with and without Nano?

## Done when

- $ per judge session (with and without Nano) and $ per household per day measured on the quota build, logged here and in `docs/evidence/`.
- The owner accepts a per-household cap and budget alert; they are set on `hearthguard-2026` and checked.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` (quota push: more eval cases, best results at the lowest price, before the quota ends Mon 2026-11-23 23:59 PT).
- 2026-11-22: done. Spec `docs/superpowers/specs/2026-11-22-p50-judge-session-cost-design.md`, plan `docs/superpowers/plans/2026-11-22-p50-judge-session-cost.md`, evidence `docs/evidence/cost.md` (raw: `docs/evidence/runs/cost-2026-11-22.json`). Session `7a21be2f-501c-4027-b88f-3a968e332d7e`.
  - **Code:** cost ledger for every cloud model call (`web/src/inference/cost/`; `hearthguardCost.summary()`, `?costlog=1`); price table moved there from the harness (TTS price added, from a summary of the pricing page: unverified). `CloudCaps` limits and the `cloud_enabled` kill switch come from Remote Config (`cloud_daily_calls`, `cloud_daily_frames`), re-read every 15 minutes by open tabs. The cap now covers text assistants (Nano still answers at the cap; otherwise "Daily cloud limit reached on this device. Try again tomorrow."), the check-in classifier and TTS, as well as the router.
  - **Measured on the quota build:** judge session $0.016 with Nano, $0.020 without (1.5 min); busiest minute 12 / 16 cloud calls. Looping audio clips drive cost (every trigger is a cloud call, even in cooldown). Household-day with Nano and no events: $0; a forgotten demo tab stops at the browser cap (about $0.65/day). Live cap check: at the cap a looping tab made no more cloud calls.
  - **Set on `hearthguard-2026` and read back (owner approved):** Remote Config 800 calls / 300 frames / `cloud_enabled` true; AI Logic per-user 50/min in all 43 regions (was 100); Gemini API flash-lite requests/day 10,000 (was 150,000; 2,000 first, raised by the owner after the review showed forgotten tabs could block judges); budget "hearthguard" alerts at 25/50/90/100% of ₪30.
  - **Tests:** `npm --prefix web test` 1394 passed (1 expected fail); `npm --prefix web run build` ok; `npm --prefix web run test:harness` 107 passed.
  - **Execution record:** all 6 plan tasks done with tests (inline execution, ledger kept); final whole-branch review by a fresh reviewer: no Critical; 2 Important fixed with failing tests first (hubs without Nano saw an SDK error at the cap; the kill switch did not reach open tabs); the third (project daily limit) went to the owner (10,000).
  - **Rulings:** household-day modelled from measured rates plus the live cap check, not a 30-minute webcam run; the in-app cap check ran on the quota build (the judged hosting deploy is not part of P50); only the flash-lite daily row was changed (TTS row as is); the check-in cap wiring has no direct test (needs a device; `guardCall` is tested).
  - **Deferred minors:** the cap message says "try again tomorrow" also when `cloud_enabled` is false; code default 500 calls vs Remote Config 800; text calls count on completion, others on attempt; the harness model picker now lists the TTS model; unpriced models add $0 with no count; the ledger rewrites the day's JSON per call (bounded); TTS price unverified.
  - **Not live yet:** the new Remote Config keys take effect on `hearthguard-2026` with the next hosting deploy of master.
  - **After merging master (`b2b3fd7`):** `npm --prefix web test` 1417 passed (1 expected fail); build ok; `test:harness` 108, `test:texteval` 61, `test:voiceeval` 32 passed. Eval runs (P48's `mode`) bypass the browser cap.
