# P114 — Reposition for any place you care about (Impeccable)

Status lives in the index (`../README.md`), not here.

## Why

The app is worded as a private home monitor for a household caregiver. The demo already shows more than that: P53's custom rules and P87's picker cover the beach, fields, wildfire smoke, flooding and a classroom. The owner chose a full repositioning on 2026-11-30: a private AI camera for any place you care about, with custom rules leading the pitch. The three voiced showcases (P115-P117) and the video (P19) are filmed on the new wording.

## Sources

- Spec `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §12 (this repositioning), §8 (privacy promise, kept)
- `PRODUCT.md` (untracked in the root; Users, Product Purpose, Positioning), `docs/design/brief.md`
- `web/src/ui/shell/` (first screen, mode picker), `web/src/demo/` (demo picker cards), `web/src/ui/hub/`, `web/src/ui/household/`
- `README.md` (pitch); P53 and P87 in `../knowledge-log.md` (the places beyond home)

## Decided

- Custom rules lead: "turn any phone into a camera and tell it what to watch for". Home safety is one use among beach, field, wildlife and classroom.
- The name Hearthguard, the lantern mark and the calm personality stay. No rename.
- Wording goes through Impeccable (`clarify` first); the UI changes only where the new wording needs it (`adapt` or `polish`).
- The privacy promise and the on-device vs cloud proof stay as they are.
- Deadline: 2026-11-30 14:00 PT. Keep it to what can land and deploy before the captures.

## Open question

Which screens and strings change, and what is the one-line pitch? (Words for "household", "home" and "caregiver" where the place is not a home.)

## Done when

- `PRODUCT.md` and `docs/design/brief.md` describe the new audience and lead story.
- The first screen, the demo picker, the hub and the household screens read correctly for a non-home place, after an Impeccable `clarify` pass.
- The README pitch matches.
- `cd web && npm test` passes, and the change is deployed from master (memory: deploy hosting from master only) and checked in the live bundle.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
- 2026-11-30: added by `/superbrainstorming` (owner: full repositioning, custom rules lead, name stays).
