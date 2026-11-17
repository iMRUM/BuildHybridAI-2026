# P15 — Rules editor and design polish

Status lives in the index (`../README.md`), not here.

## Why

Design is a quarter of the score: "a complete, coherent product experience, not just a technical proof of concept".

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (rules)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.5 (modes)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1 (judging)

## Decided

- Built-ins can be toggled and edited (sources, actions) but not deleted; a custom rule is one sentence plus actions and sources.

## Open question

What is the visual system? How does the custom-rule editor flow (including a test-on-current-frame preview)?

## Done when

- A rules editor covers built-in toggles and custom-rule create, edit and delete, with action and source pickers.
- The visual language is consistent across hub, node and alerts modes; the mobile layouts of node and alerts are checked on the Pixel.
- Empty, loading and error states exist for every screen.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
