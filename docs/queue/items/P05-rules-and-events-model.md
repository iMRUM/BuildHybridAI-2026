# P05 — Rules and events model

Status lives in the index (`../README.md`), not here.

## Why

The shared model that the router, actions, alerts, escalation and editor all depend on.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (rules: structure, built-ins, custom, unattended)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4 (event record, snapshots, roles)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.6 (Firestore)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §6 (settled decisions)

## Decided

- One engine for built-in and custom rules, using the §5.2 rule structure.
- "Unattended" means nobody has been seen in that room for the configured window (2 min default), across all of the room's cameras.
- Member roles are `primary` and `secondary`.

## Open question

What is the Firestore schema for households, members, sources, rules, events and presence? What are the exact first-draft prompts for the 7 built-ins?

## Done when

- Typed models and Firestore persistence for households, members, rules, events and presence.
- The 7 built-ins are defined with first-draft prompts; they can be turned on or off but not deleted.
- Custom rules can be created, edited and deleted (API level).
- The room presence / unattended logic has unit tests that pass.
- Firestore rules restrict every document to household members, with emulator rule tests that pass.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
