# P88 — Critique and redesign of the new-rule flow (Impeccable)

Status lives in the index (`../README.md`), not here.

## Why

The owner (2026-11-29) wants the "+ New rule" flow critiqued with the Impeccable design skill, with the critique's suggested updates applied, plus four fixed changes:

- Rename "Write it for me" to **Generate**.
- Put a **Surprise me** (shuffle) button next to Generate. It picks a rule from the rules collection.
- Rename the "Change the details" fold to **Advanced**.
- Open "+ New rule" on the **Custom** tab by default. Today it opens on the collection whenever unused collection rules exist (`RulesDrawer.tsx`, `setNewTab`).

## Sources

- `web/src/ui/hub/rules/RulesDrawer.tsx` (`NewRuleTabs`, default tab), `CustomEditor.tsx` (writer box, "Write it for me", the "Change the details" fold), `CollectionPicker.tsx`, `rules.css`, and their tests
- P78 and P85 item logs (the new-rule tabs and the live example in the rule box)

## Decided

- Run an Impeccable critique first, then redesign from it.
- The four owner changes above are fixed; the critique does not overturn them.
- Placed before P19 so the video shows the redesigned flow.

## Open question

What does Surprise me do exactly: fill the box with a collection rule's sentence for Generate to work on, or offer that collection rule to add directly? Which critique findings fit before the deadline?

## Done when

- A written critique exists, and each suggested update is applied or explicitly turned down with a reason.
- The four owner changes ship.
- The `web/` tests pass, and the flow has been checked in Chrome on the hosted demo.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added via /add from an owner request.
