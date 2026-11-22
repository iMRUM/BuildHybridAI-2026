# P58 — Clear messages at the cloud cap and when paused

Status lives in the index (`../README.md`), not here.

## Why

P50 added a daily cloud cap for every cloud call and a Remote Config kill switch (`cloud_enabled`). Two messages mislead: at the cap, camera tiles say "Cloud didn't answer" instead of naming the limit; and when the owner switches the cloud off, `CapReachedError` says "Daily cloud limit reached… Try again tomorrow", which is wrong for a pause.

## Sources

- `docs/evidence/cost.md` (P50): "The cap stops a forgotten tab"
- `web/src/inference/router/cap.ts` (`CapReachedError`, `capLimits`)
- `web/src/inference/router/router.ts` (vision `capped` outcome, audio `skipped` "daily cloud cap")
- `web/src/ui/hub` (tile status text)
- `web/src/inference/text/assistant.ts`, `web/src/ui/hub/digest/DigestCard.tsx`, `web/src/ui/hub/rules/writeRule.ts`

## Decided

- Owner, 2026-11-22: queued from P50's final review.

## Open question

What exactly should a tile and the text assistants say in each case (cap reached vs cloud paused by the owner), and should the hub show one banner instead of per-tile text?

## Done when

- At the daily cap, tiles name the limit (not "Cloud didn't answer"); tested.
- With `cloud_enabled=false`, Ask, the digest, the rule writer and the tiles say cloud AI is paused, not "try again tomorrow"; tested.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` from P50's final review.
- 2026-11-22: done.
  - **What changed:**
    - `cap.ts` gains `CloudStop` (`limit` or `paused`, paused wins), `cloudStop()`, `STOP_REASON` and `CloudCaps.visionStop()`.
    - `CapReachedError(kind)` reads "Daily cloud limit reached on this laptop. It resets at midnight." or "Cloud AI is paused by the owner." Ask, the digest and the rule writer show it.
    - The router and audio paths log `reason: "daily cloud cap"` or `"cloud paused"`. The 10 s cloud-vision interval logs no reason, because it is not a stop.
    - Tiles say "Cloud limit reached / Cloud AI paused, alert sent on-device" (badge `cloud ?`, which fixes the old wrong `cloud ✓` on undecided confirms), and "…, sound not checked" or "…, camera not checked" with no badge.
    - New `CloudStopBanner` in the hub names the stop and when it ends. It never claims on-device checks run without Nano, and it covers the 300-frame cloud-vision limit.
  - **Rulings:**
    - The vision reason comes from `visionStop` (interval ≠ stop).
    - A stopped audio check that left a cooling rule out keeps P57's rule and does not set the tile; the banner names the stop.
    - `voice/tts.ts` caps type widened.
    - No ESLint config in `web/`, so lint was skipped.
  - **Tests:** `cd web && npx vitest run --exclude 'test/**'` gives 128 files, **1504 passed + 1 expected fail** (baseline 1472). `npx tsc --noEmit -p .` is clean, and `npm run build` is OK.
  - **Final whole-branch review:** fresh reviewer (opus) found 0 critical and 3 important, all fixed test-first (`e03f6b8`). Deferred minors:
    - Confirm-at-limit badge label "Cloud didn't answer" beside the limit text.
    - "on this laptop" wording reaches phone check-in/TTS errors (console-only today).
    - Redundant `tick` prop.
  - **Out of scope (spec):** the timeline line "cloud didn't answer, alert sent anyway" (needs `firestore.rules`).
  - **Spec:** `docs/superpowers/specs/2026-11-22-p58-cloud-cap-and-pause-messages-design.md`. **Plan:** `docs/superpowers/plans/2026-11-22-p58-cloud-cap-and-pause-messages.md`.
  - **Session:** `faae5202-a1bf-4584-8352-dae4624c4213`.
