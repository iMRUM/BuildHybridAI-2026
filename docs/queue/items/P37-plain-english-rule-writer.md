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
- 2026-11-21: **Done.** The New rule form has a "Describe it in your own words" box with a **Write it for me** button. One sentence goes to Gemini through P36's `PREFER_ON_DEVICE` text assistant (new JSON mode: a response constraint on Nano and a response schema in the cloud), and the draft fills the form for review. Nothing is saved without Save. The model returns room names; `web/src/ui/hub/rules/writeRule.ts` maps them to cameras or mics, repairs small problems with a note, and rejects bad drafts with "Couldn't turn that into a rule: <reason>. Try rephrasing, or fill in the form yourself."
  - Spec: `docs/superpowers/specs/2026-11-21-p37-plain-english-rule-writer-design.md`. Plan: `docs/superpowers/plans/2026-11-21-p37-plain-english-rule-writer.md`. Executed inline (Native), session e1584615-4a88-435f-b3d0-75a1b9d7b997.
  - Tests: `npm --prefix web test` → 104 files, 1096 passed; `tsc --noEmit` clean.
  - Live on Nano (3 rounds) and in the cloud (`?nano=off`):
    - "tell me if the dog gets on the sofa" → visual, living-room camera, push.
    - "if the dog barks" → audio, push.
    - "bark if the cat is on the kitchen counter" → kitchen camera, bark on the detecting device.
    - Gibberish and questions → rejected.
  - In the hub on the emulators: Write it for me filled Look + Sofa cam (Living room) + Push to phones with "Drafted on this laptop". Save created the enabled "Dog on sofa" rule. "if the dog barks" gave Listen + Push.
  - Live tuning, each with a test:
    - an `understood` flag rejects gibberish (Nano copied the prompt's example);
    - a "bark if…" / "play a chime" request is read from the owner's own words when the model picks no sound;
    - naming every room means the whole home;
    - "An cat" is corrected to "A cat";
    - SDK errors (`kErrorUnknown`) show as "the AI didn't answer".
  - Final review by a fresh reviewer: three Important findings, all fixed with tests that failed first:
    - the sound check fired on noun phrases ("Chime from the front door");
    - escalate could be left without push;
    - a wrong "watches all cameras" note.
  - Deferred minors:
    - no note when the home has no camera/mic of the needed kind;
    - a blank room name stops "every room = all" from working;
    - "every room = all" silently covers rooms added later;
    - a draft overwrites a hand-typed name, and the form stays editable while writing;
    - more than 12 cameras in one room gives a raw validator message;
    - "An hour" becomes "A hour";
    - duplicate notes would clash as React keys;
    - an owner-typed `</sentence>` reaches the prompt (owner-only, and the output is constrained).
- 2026-11-21: Merged master (P35 speak action) into the branch; kept both the `writer` and `onPreviewSpeak` props in CustomEditor/RulesDrawer. `npm --prefix web test` → 109 files, 1153 passed; `tsc --noEmit` clean. The rule writer does not draft `speak` actions yet (possible follow-up).
