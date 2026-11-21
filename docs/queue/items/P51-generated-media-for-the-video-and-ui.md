# P51 — Generated media for the video and UI

Status lives in the index (`../README.md`), not here.

## Why

Veo and Imagen are free on the quota only until Monday. Generated illustrations and short shots can lift the redesign (P40-P41) and the demo video (P19) without unlicensed media.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §10.4
- `docs/queue/items/P19-demo-video.md`, `docs/queue/items/P40-visual-system-v2-and-first-screen.md`
- `tools/clipgen/README.md`
- README "Settled": the video opens with the friend's house (a real story)

## Decided

- Owner, 2026-11-21: approved.
- Quota project `fbailogic26vrt-3058` is free only until Mon 2026-11-23 23:59 PT; nothing may run on it after that (billed). The judged app stays on `hearthguard-2026`.
- Generated media never replaces the real opening story or the real cat footage; it is labelled synthetic in licenses.
- Tooling lives in `tools/mediagen` (reusing `tools/clipgen` code by import or copy), so it runs in parallel with P45.
- Not app runtime AI, so §6's "no ML outside Firebase AI Logic" does not apply (as in §10.4).

## Open question

What to make: UI empty-state and onboarding illustrations, B-roll for P19, a draft voiceover? Should video B-roll be made at all, given the "real story" opening?

## Done when

- Chosen assets are in `assets/generated` with prompts and `LICENSES.md` entries, and the P19 and P40 item Logs point to them.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` (quota push: more eval cases, best results at the lowest price, before the quota ends Mon 2026-11-23 23:59 PT).
