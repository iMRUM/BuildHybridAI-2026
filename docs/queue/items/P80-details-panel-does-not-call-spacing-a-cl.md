# P80 — Details panel does not call spacing a cloud limit

Status lives in the index (`../README.md`), not here.

## Why

The hub's "How it decided" details count frames held back by the 10 s per-camera spacing as "over the cloud limit", which reads as if the daily cap was hit. Judges reading the hybrid numbers get the wrong story.

## Sources

- `docs/queue/items/P14-try-the-demo-household.md` (Log, 2026-11-28 new work)
- `web/src/ui/hub/HybridPanel.tsx`, `web/src/ui/hub/StatusStrip.tsx`
- `.impeccable/critique/2026-11-28T13-09-29Z__web-src-ui-hub-hubscreen-tsx.md`

## Decided

Owner approved adding it (2026-11-28). Judge-facing; do before P19 and P38.

## Open question

Which counts does the router report for spacing versus the daily cap, and what plain words show each?

## Done when

- Frames skipped for spacing and frames refused by the daily cap are counted and labelled separately in the details panel.
- A test covers both labels; the hosted demo after a few minutes shows no "over the cloud limit" while under the cap.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-28: added from P14's new work, owner approved.
- 2026-11-29: done. The router's stats split vision `capped` by the stop reason: `cloud.capped` counts only frames refused by the daily cap or the owner's pause, and the new `cloud.spaced` counts frames held back by the 10 s per-camera spacing. No router or outcome-type change. Details panel (wording from Impeccable `clarify`): "Frames held back: one per camera every 10 s" and "Frames not sent: daily cloud limit reached or cloud paused". Decision rows for a held-back frame read "Not sent" · "Frame for a cloud check" · "Held back (one frame per 10 s)". "Over the cloud limit" is gone from `web/src`. The debug screen shows the held-back count too. Tests: `cd web && npx tsc --noEmit && npm test` → 172 files, 2291 passed, 1 expected fail. New tests: stats "vision frames held back by spacing count apart from the cap (P80)", components "details label spacing and the cloud limit apart (P80)", verdict "spacing-held vision: not sent, held back (P80)" and "a vision frame that was not sent never says it was checked in the cloud (P80)". Final whole-branch review by a fresh reviewer: no Critical or Important findings. One minor was regraded and fixed: a not-sent row had said "Checked a frame in the cloud". Deferred minors: `cloud.vision` (debug screen only) still counts frames that were not sent; `stats.ts` repeats `verdict.ts`'s `stopOf`. The hosted check runs after the merge to master and the Hosting deploy (see the next entry). Spec: `docs/superpowers/specs/2026-11-29-p80-spacing-is-not-a-cloud-limit-design.md`. Plan: `docs/superpowers/plans/2026-11-29-p80-spacing-is-not-a-cloud-limit.md`.
- 2026-11-29: hosted check. Deployed Hosting from master at 789dbe8; the live bundle `assets/index-Dc86pw_Z.js` matched `web/dist`. Try the demo hub on https://hearthguard-2026.web.app ran cloud vision for about 3 minutes. "How it decided" showed "Frames held back: one per camera every 10 s = 64" and "Frames not sent: daily cloud limit reached or cloud paused = 0". Held-back rows read "Not sent · Frame for a cloud check · Held back (one frame per 10 s)". "over the cloud limit" was nowhere on the page. *Done when* met.
