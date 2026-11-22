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

### 2026-11-18: done

- **Spec:** `docs/superpowers/specs/2026-11-18-p05-rules-and-events-model-design.md`. **Plan:** `docs/superpowers/plans/2026-11-18-p05-rules-and-events-model.md`. Executed inline (Native), with a fresh whole-branch review at the end.
- **Changed:**
  - `web/src/rules/`: `model.ts` (types and validators), `builtins.ts` (7 built-ins, first-draft prompts, `promptVersion` 1), `merge.ts` (`effectiveRules`, `rulesForSource`, `resolveFireRule`), `cooldown.ts`, `stillness.ts` (person-fallen "not moving" logic), `presence.ts` (`PresenceTracker`, unattended logic, throttled save), and the repos `rulesRepo.ts`, `eventsRepo.ts`, `presenceRepo.ts`, `sourcesRepo.ts`.
  - `web/src/household/household.ts`: roles are `primary`/`secondary` (legacy `"owner"` is read as primary); adds `updateSettings` and `saveMemberProfile`.
  - `firestore.rules`: member-only, role-checked, schema-validated `members`, `sources`, `rules`, `events`, `presence` under `households/{hid}`. Built-ins cannot be deleted. Event `status`/`cloud`/`ack` are write-once. Every action and source id in a list is validated.
- **Tests (fresh run 2026-11-18):** `npm --prefix web test` gives 11 files and 111 tests passed. `npm --prefix web run test:rules` gives 3 files and 72 tests passed. `npm --prefix web run build` exits 0.
- **Final review:** fresh reviewer (opus): 0 Critical, 2 Important, both fixed with tests that failed first:
  - a room label with "/" made every presence save fail;
  - over-long or out-of-range model output made the event write fail.

  8 minors are deferred (see the knowledge log).
- **Rulings during execution:**
  - Member profiles hold `displayName` only, no email (PII readable by the whole household); the spec is amended.
  - A rule's source list is capped at 12 ids.
  - Restored presence rooms count as saved.
  - `updateCustomRule` validates the merged result.
  - `saveSource` creates or updates by id.
- **Nothing deployed:** the new `firestore.rules` reach production with the next `hosted:firebase` deploy (P10 or P13).
