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
