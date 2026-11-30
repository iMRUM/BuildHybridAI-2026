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
- 2026-11-30: done (session 64988705-bca7-4692-92dc-ca7e17f2bf82). Spec `docs/superpowers/specs/2026-11-30-p121-rule-writer-any-place-design.md`, plan `docs/superpowers/plans/2026-11-30-p121-rule-writer-any-place.md`.
  - **Changed:** `rulePrompt.ts` wording only: "a person who watches a place they care about (a home, a beach, a field, a classroom…)", "a private AI camera", list header `Places watched here (rooms or areas):` (empty: "(no places set up yet)"), `understood` = seen or heard "at a watched place" (not tied to the list, so a hub with no sources still gets drafts), reject list adds "the weather somewhere else", no place named covers "every place". Schemas, the `rooms` field and detection prompts unchanged. Open question answered: keep the field name, change the wording.
  - **Tests:** `rulePrompt.test.ts` 7/7 (two new P121 tests); `npm test` 186 files, 2734 passed + 1 expected fail; `npm run test:texteval` 71/71; build OK.
  - **Live eval** (`tools/texteval`, new household `outdoor` Beach/Field/Classroom and `empty`, cases r49-r55; results in `tools/texteval/results/2026-11-30-p121-*.json`):
    - Nano (55×2): master prompt 103/110 (outdoor+empty 16/16 already); first rewording with "indoors or outdoors" 96/110 and accepted "tell me if it rains in Paris" 2/2 (file overwritten; numbers in the fix commit message); final 101/110, outdoor+empty 16/16, Paris rejected 2/2 (r14/r23 misses reran 3/3 and 2/3: noise).
    - Cloud gemini-3.5-flash-lite: master 53/54, first rewording 54/54 (`after-v1-cloud`), final 54/55 (r35 garage reran 3/3 pass).
  - **Premise note:** the old prompt already understood beach/field/classroom on both models; the change is for the pitch's consistency and an explicit outdoor eval, not a fix of observed rejections.
  - **Final review** (fresh reviewer): no critical; important "empty place list could reject everything" fixed with a RED→GREEN test and r55. Deferred minors: r48 Paris only on the home household; home wording in `writeRule.ts:83` comment and `writeRule.test.ts:95` title.
  - **Pending after merge:** deploy Hosting from master and check `Places watched here` in the live bundle.
