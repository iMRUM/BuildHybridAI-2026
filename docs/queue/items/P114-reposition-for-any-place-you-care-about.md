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
- 2026-11-30: done on branch `P114-reposition-for-any-place-you-care-about` (session b5636792-939c-4c4b-981f-0373b12971cf). Spec `docs/superpowers/specs/2026-11-30-p114-reposition-any-place-design.md`, plan `docs/superpowers/plans/2026-11-30-p114-reposition-any-place.md`, copy table (Impeccable clarify) `docs/design/p114-copy.md`.
  - Owner's choice: "Devices + People". Privacy wording says "your devices" (with "unless something is probably wrong"), the Household screen and menu item are "People", the hub's quiet state is "All quiet.", the sign-in pitch is "Turn any phone into a camera and tell it what to watch for. A private AI camera for any place you care about."
  - Changed: sign-in, first-screen footer, hub (status, hybrid counters, rules empty state, Ask box label, member note, rule editor note, loading), header status and menu, People and join screens, member and setup errors, alert detail, alerts loading; server owner-name fallback ("the owner") and email footer ("(People)"). PRODUCT.md is now tracked and rewritten (audience, purpose, positioning); brief §1 amended; README leads with custom rules, the fire story moved below.
  - Tests: `cd web && npm test` → 186 files, 2716 passed, 1 expected fail; `cd web && npx tsc -b` clean; `cd functions && npm run test:emulator` → 7 files, 124 passed; `tools/check-doc-links.sh README.md PRODUCT.md docs/design/p114-copy.md` clean (brief.md's broken links predate this item).
  - Execution: native (inline), ledgered; final whole-branch review by a fresh Opus reviewer: 0 critical, 4 important (all fixed: three "Loading household…", the rule editor's privacy note lost its "unless", server owner fallback and email footer, README baby alert needs the Nursery mic), 6 minor deferred: StatusStrip aria-label "Home status"; AddSourcePanel "Room" label for non-home places; hubState "and N more rooms"; NodeScreen/PairPhoneQr "facing the room"; Countdown "Add one" visible to demo guests; README "deleted after 24 h" is really 24-48 h.
  - Ruling: AI prompt text unchanged (eval numbers). `web/src/inference/text/rulePrompt.ts` tells the rule writer a sentence is understood only if it is sensed "in a home", so a beach or field rule typed in may be rejected: follow-up.
  - Deploy: hosting (and functions for the two server strings) from master after the merge, then check the live bundle.
