# P61 — Say when the first alert reached no phone

Status lives in the index (`../README.md`), not here.

## Why

The primary push has the blind spot P52 fixed for escalation: `notifyEvent` stamps `notifiedAt` even when no primary device holds a push token (`no-devices`). Nothing tells the owner their phone never got the alert, so a fire can be "alerted" with nobody notified.

## Sources

- `functions/src/notify.ts` (`KINDS.primary`, `markSent`, `no-devices`)
- `web/src/ui/alerts` (alert detail and feed), `web/src/ui/hub` (where the hub could warn)
- `docs/queue/items/P52-say-when-escalation-reached-nobody.md` (the pattern: a result field next to the stamp)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4

## Decided

- Same shape as P52: keep `notifiedAt` as the handled marker, record the outcome next to it.
- Owner approved queueing this (2026-11-22, Claude's recommendation).

## Open question

Where should "no phone got this alert" show: on the hub (which is in the room and on screen), on the alert detail, or both, and with what copy?

## Done when

- A primary push that reaches no device is recorded as such in Firestore, and the trigger does not resend it.
- The chosen screen says no phone got the alert; tested.
- `functions` tests, `cd web && npm test`, `npm run test:rules` and `npm run build` pass; deployed with `hosted:firebase`.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` extend mode from P52's final review. Owner approved queueing it.
- 2026-11-22: done. Spec `docs/superpowers/specs/2026-11-22-p61-first-alert-reached-no-phone-design.md`, plan `docs/superpowers/plans/2026-11-22-p61-first-alert-reached-no-phone.md`. `notifyEvent` (primary) writes `notifyResult: "sent" | "no-devices"` in the same batch as `notifiedAt`, which stays the handled marker (a second call returns `already-sent`, no send). Escalation is unchanged (no `notifyResult` on it, tested). `firestore.rules` accept `notifyResult` only from the Admin SDK (absent at create, refused on client updates; members can still ack). UI, via one helper `reachedNoPhone`: the alert detail says "No phone got this alert. Alerts aren't turned on on a main contact's phone."; the feed row carries a "No phone alerted" badge; the hub shows a `NoPhoneBanner` (owner's pick over a timeline line) for the newest open no-phone alert, "No phone got the last alert: <rule> — <room>, <time>. Turn on alerts on a phone so the next one reaches you." with Dismiss (hides that alert and older ones in this tab; a newer one brings it back; ack anywhere clears it). Tests: `npm --prefix functions test` → 86 passed; `npm --prefix functions run test:emulator` → 82 passed; `npm --prefix web test` → 129 files, 1485 passed, 1 expected fail; `npm --prefix web run test:rules` → 162 passed; `npm --prefix web run build` and `npm --prefix functions run build` → ok. Deployed with the owner's OK to `hearthguard-2026`: `firestore:rules` first, then `functions` ("Deploy complete!", all 9 functions updated). Hosting not deployed from the worktree (no `web/.env*.local`); the new copy goes live with the next hosting deploy of master. Executed inline (Native); final whole-branch review by a fresh reviewer: no Critical; one Important (a dismissed banner came back for an older alert once the newer was acked) fixed test-first. Rulings: deploy after the final review; rules before functions. Deferred minors: `markSent` takes `PrimaryResult` for both kinds (safe; naming); "the last alert" copy names the newest *open* no-phone alert even if a later alert reached a phone (owner's call); no test of this banner beside the other hub banners. Session `7e50409a-7791-4f16-8b40-deba875bb435` (`claude --resume 7e50409a-7791-4f16-8b40-deba875bb435`).
