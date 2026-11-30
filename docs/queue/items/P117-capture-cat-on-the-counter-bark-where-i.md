# P117 — Capture: cat on the counter, bark where it was seen

Status lives in the index (`../README.md`), not here.

## Why

Third showcase of the new demo video (spec §12): the owner's own story, a rule that acts. The bark plays on the device that saw the cat.

## Sources

- Spec `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §12 (showcase 3), §5 (rule actions: sound on the detecting device)
- `web/src/demo/` (cat card), `assets/sounds/bark.mp3`; P19's parked spec (cat clip that leaves the counter, audio capture from the PulseAudio monitor)

## Decided

- Claude records the hub screen with app audio (the bark); the owner records the voice afterwards from Claude's timed transcript.
- Outputs: `video/transcripts/P117.md`, raw takes in `video/takes/P117/` (large media gitignored).
- The narration says the bark plays; it does not claim the bark made the cat leave unless the footage shows it.
- Filmed on P114's wording.

## Open question

Demo cat card or the rule written live ("When the cat is on the kitchen counter, bark"), and which cat clip?

## Done when

- One clean take: the cat on the counter is detected, the rule chip lights, and the bark is heard.
- The transcript exists with per-shot timings, and the owner's voice track is lined up with the take.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
- 2026-11-30: added by `/superbrainstorming`.
