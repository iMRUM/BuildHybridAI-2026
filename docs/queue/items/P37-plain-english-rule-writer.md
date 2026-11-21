# P37 — Plain-English rule writer

Status lives in the index (`../README.md`), not here.

## Why

Typing a rule's fields is the slowest part of the product experience. Saying "tell me if the dog gets on the sofa" and getting a ready draft makes custom rules feel effortless (Design), and it is another on-device use.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §10.3 (plain-English rule writer)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (rule structure)
- `web/src/ui/hub/rules/` (rules drawer from P15)
- P36's text-model wrapper in `web/src/inference/text`

## Decided

- Nano returns a JSON draft; the user reviews it in the editor before saving.
- Same `PREFER_ON_DEVICE` wrapper as P36.

## Open question

Which fields does the draft fill (detect text, modality, sources by room name, severity, actions, cooldown)? How are invalid drafts handled?

## Done when

- Typing "tell me if the dog gets on the sofa" in the rules drawer fills a draft with visual modality, a living-room camera, and a push action. Saving it creates a working custom rule.
- An audio sentence ("if the dog barks") gives an audio rule.
- An invalid draft is rejected with a clear message, and tests cover it.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` after a review of the Devpost site (spec §10).
- 2026-11-21: Design waiting for owner review: docs/superpowers/specs/2026-11-21-p37-plain-english-rule-writer-design.md
- 2026-11-21: Owner approved the design.
