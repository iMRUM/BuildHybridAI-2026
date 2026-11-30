# P121 — Rule writer understands places beyond home

Status lives in the index (`../README.md`), not here.

## Why

P114 repositioned Hearthguard as a private AI camera for any place you care about, but the plain-English rule writer's prompt still says it serves "a home owner" and marks a sentence `understood: true` only if it is something sensed "in a home". A beach, field or classroom rule typed in live may be rejected, which would contradict the new pitch in the showcases (P115-P117) and the video (P19). P114's final review flagged it; the owner queued it as needed for the submission.

## Sources

- `web/src/inference/text/rulePrompt.ts` (lines ~13-22: "home owner", "Rooms in this home", "in a home")
- The rule writer's tests and any eval that scores it (grep `rulePrompt` in `web/src` and `tools/`)
- Spec `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §12; P114's Log (Ruling on AI prompts)

## Decided

- Change only the rule writer's prompt wording: any place, not only a home. The detection prompts (`inference/router`, `inference/cloud`) stay unchanged so the accuracy numbers stay valid.
- Gibberish and non-sensing requests must still come back `understood: false`.

## Open question

Does the prompt's room list (built from the hub's sources, "Rooms in this home") still make sense when a source is named "Beach"? Keep the field name, change only the wording?

## Done when

- A beach, a field and a classroom sentence come back `understood: true` with sensible rooms, and a nonsense sentence still `false`, checked against the real model (on-device or cloud, as the writer runs) and in unit tests of the prompt text.
- `cd web && npm test` passes; deployed from master before the P115-P117 captures and checked in the live bundle.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added from P114's final review (owner: needed for the submission, todo).
