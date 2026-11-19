# P31 — Stove-left-on built-in (stretch)

Status lives in the index (`../README.md`), not here.

## Why

More breadth for the judges, and a common real hazard: a hob left on in an empty kitchen. This was split out of P16 on 2026-11-19, because it is a different kind of work from P16's audio rules.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (the optional stove-left-on rule, "built-in custom-style") and §5.3 (on-device check)
- `docs/queue/items/P16-extra-built-in-rules-stretch.md`, Log 2026-11-19
- `web/src/rules/builtins.ts` (`FIRE_DETECT`, and the unattended condition as the pattern)

## Decided

- Owner, 2026-11-19: build it only if time remains before submission. Drop it on 2026-11-27 if it is not done.
- It is a visual rule with a presence and duration condition (stove on, nobody seen in the kitchen for N minutes), like unattended fire.

## Open question

How does Nano tell "stove on" (a flame, a glowing element, a steaming pan) from a stove that is off? An induction hob shows little. How is the on-device half tested, given that the cloud harness only scores the cloud check?

## Done when

- The rule's on-device and cloud checks are scored on labelled footage (owner-filmed or CC0), with results logged.
- It runs as a built-in in the hub and fires on a staged "stove on, kitchen empty" clip.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
