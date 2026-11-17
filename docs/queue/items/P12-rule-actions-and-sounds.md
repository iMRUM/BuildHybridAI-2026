# P12 — Rule actions and sounds

Status lives in the index (`../README.md`), not here.

## Why

Rules that act. The cat deterrent and the fire siren come from here.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4 (sound actions)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (actions, cooldown)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1 (cat story)

## Decided

- Built-in sounds: bark, clap, siren and chime, plus user upload.
- A sound plays on the device that detected the event, on the hub, or on all devices.

## Open question

Where do the sound library and uploads live? How do commands reach the node? How do cooldown semantics work across sources?

## Done when

- Phase C milestone: the custom rule "cat on the kitchen counter → bark" plays the bark on the Pixel when the cat (or the P04 cat clip) is seen by its camera; the cooldown prevents repeats.
- The siren plays on the hub for unattended fire.
- An uploaded custom sound works.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
