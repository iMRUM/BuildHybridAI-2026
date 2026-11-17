# P09 — Hub dashboard

Status lives in the index (`../README.md`), not here.

## Why

The screen judges look at most. It must show the hybrid design working.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.5 (hub mode)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.3 (attribution counter)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1 (judging criteria)

## Decided

- It shows source tiles, an event timeline, a hybrid counter ("frames that left the home" by reason), and a model status panel.

## Open question

What are the layout, information hierarchy, and live states of each tile?

## Done when

- Source tiles show a live preview, the last verdict, and an on-device/cloud badge.
- The event timeline shows events live from Firestore.
- The hybrid counter and model status panel are wired to real router data (after P08) or a typed interface ready for it.
- The layout works at laptop size and is checked in the browser.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
