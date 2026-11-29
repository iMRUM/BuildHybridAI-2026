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
- 2026-11-29: done.
  - **Critique:** Impeccable dual-agent critique, 21/40 (`docs/design/p88/critique.md`); every suggested update is applied or turned down with a reason in the spec. After shots: `docs/design/p88/after/`.
  - **Owner changes shipped:** "Write it for me" → **Generate**; **Surprise me** shows an unused rules-collection rule as a card (Add rule / Make it my own), never one already in use (owner's choice A); "Change the details" → **Advanced**; "+ New rule" always opens on **Custom** (now the first tab, box focused).
  - **Critique fixes applied:** a failed Generate carries the sentence into an opened Advanced and names the cause (unreachable vs unparsed vs cloud limit); before a draft only Generate (primary), Surprise me, Advanced, Cancel; "Keep editing" contrast (`.banner button.primary`); one sentence label; a card goes "Out of date" when the box changes and its Save (and Advanced's) is disabled; Generate again keeps hand edits (also those made while drafting); drafting placeholder with focus kept (`aria-disabled`) and focus to the card; collection rows and cards have plain summaries (`collectionSummary.ts`); "Added <name>." notice; Cancel asks before discarding; no Enabled switch on new rules; describe padding; Ctrl/Cmd+Enter; long action wording on the card.
  - **Verified:** `cd web && npm test` → 2201 passed, 1 expected fail; `npm run build` ok. Final whole-branch review (fresh reviewer): 3 Important fixed test-first, 4 minors deferred (knowledge log). Local check in Chrome on the guest demo (all states). Hosted: deployed hosting from this branch at `02ad57f` (owner approved) and checked on `hearthguard-2026.web.app` (Custom default, box focus, Surprise card, Generate → card); the check found the Surprise card staying beside a generated card, fixed in `f84cbc8` (not yet deployed).
  - **Spec:** `docs/superpowers/specs/2026-11-29-p88-new-rule-flow-design.md`. **Plan:** `docs/superpowers/plans/2026-11-29-p88-new-rule-flow.md`.
