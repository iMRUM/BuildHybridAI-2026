# P91 — Camera card: ready badge and rule chips (Impeccable)

Status lives in the index (`../README.md`), not here.

## Why

The owner (2026-11-29): a camera card should show at a glance what it watches for and which of those things went off. Two parts:

- An Impeccable review, critique and redesign of the hub camera card, applying the recommendations Impeccable makes.
- A badge row on every card: a green **Ready** badge on the left, then one badge per rule applied to that camera, summarized to two or three words (e.g. "Unattended fire", "Cat on counter"), each with a small "rule" caption beneath it so it reads as a rule that is applied and ready. When a condition is met, the Ready badge changes to that alert's type, the rule or rules that matched are highlighted, and the rest are grayed.

## Sources

- `web/src/ui/hub/SourceTile.tsx`, `verdict.ts`, `where.ts`, `hub.css`
- `web/src/rules` (rule model and built-ins)
- `PRODUCT.md`, `docs/design/brief.md`, `docs/design/contrast-pairs.json`
- The Impeccable design skill (`impeccable:impeccable`)

## Decided

- Ready badge on the left, green when armed; it becomes the alert type (with its severity colour) when a condition is met.
- One 2-3 word chip per applied rule, each with a small "rule" caption beneath.
- On a match, the matched chip(s) are highlighted and the others grayed.
- Impeccable's critique of the card is recorded and its fixes applied.

## Open question

Where do the 2-3 word summaries of custom rules come from (a stored short label, the rule writer, a heuristic)? How do chips overflow when a camera has many rules? What does the card show while a check is still running versus confirmed?

## Done when

- Every hub camera card shows Ready plus its rule chips.
- A met condition flips the badge to the alert type and highlights only the matching chip(s), graying the rest.
- The Impeccable critique is recorded and its fixes applied.
- Tests cover the ready, matched and grayed states, and the `web/` tests pass.
- Checked in Chrome on the hosted app, including the demo.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added via /add from an owner request.
