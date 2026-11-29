# P88 — New-rule flow redesign (design)

2026-11-29. Item: `docs/queue/items/P88-critique-and-redesign-of-the-new-rule-fl.md`. Critique: `docs/design/p88/critique.md` (Impeccable, 21/40).

## Chain instructions

- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P88` first, which closes the item and then finishes the branch.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-29-p88-new-rule-flow-design.md` in place of `superpowers:writing-plans`.

## Intent

The owner wants "+ New rule" to be the flow the demo video (P19) shows: quick to understand, one obvious next step, never a dead end. A judge should get from "+ New rule" to a saved rule in under a minute, even when Gemini can't be reached.

- **Goals:** the four owner changes; every P1 and P2 critique issue plus the small fixes (owner: "All P1 + P2").
- **Non-goals:** a new visual language (the P78 look is frozen for P19); changes to the rule engine or the built-in rules' logic.
- **Anti-goals:** Surprise me creating a custom copy of a built-in rule (it would lose presence, fire-yield and stillness logic); Surprise me offering a rule the home already uses (owner).

## Constraints

- Touches only `web/src/ui/hub/rules/` plus one rule in `web/src/styles.css` (the banner button contrast). No change to `web/src/rules/`.
- UI in English; no third-party icons (draw the shuffle icon as an inline SVG, like `shell/icons`).
- No hosting deploy without the owner's OK (`hosted:firebase` is not in this item's touches). The Chrome check on the hosted demo happens after the owner approves a deploy.

## Approaches (Surprise me)

The owner chose **A**, with only unused rules.

- **A. Show a collection rule card** (chosen): a random unused collection rule appears as a card with "Add rule"; the real built-in turns on with its full logic. "Make it my own" copies a plain sentence into the box.
- B. Fill the box with the built-in's sentence: turned down, because Generate would make a weaker custom duplicate.
- C. Fill the box with a curated idea: turned down, because it isn't from the collection.

## Design

### Owner changes (fixed)

1. "Write it for me" becomes **Generate** (busy: "Generating…").
2. **Surprise me** (shuffle icon + label, secondary) sits next to Generate. Each press shows a different **unused** collection rule as a card. It cycles through them without repeats until all have been shown, then starts again. It never shows a rule in use. With no unused rules it is disabled, with the hint "Every rule in the collection is already in use."
   - The card has the rule name, a one-line plain summary, where-badge ("On this laptop" / "Cloud (sound)") and severity, then **Add rule** (primary) and **Make it my own** (link-style).
   - **Add rule** turns the built-in on (`setBuiltinOverride(id, {enabled: true})`), then returns to the list with an "Added <name>." status.
   - **Make it my own** puts the summary sentence into the box and clears the card, ready for Generate.
3. The fold "Change the details" becomes **Advanced**.
4. "+ New rule" always opens on **Custom**. The tab order becomes Custom, then From the rules collection. Focus goes to the sentence box.

### Critique fixes

| # | Issue | Disposition |
|---|---|---|
| 1 | P1 failed Generate is a dead end | Applied. On failure, copy the sentence into the form's detect (and name, unless typed) and open Advanced. Message by cause: model unreachable / App Check / network: "Gemini couldn't be reached. Your sentence is in Advanced below: pick where and what happens, then save." A reply that can't be parsed: keep today's "Try rephrasing…" wording. |
| 2 | P1 pre-draft hierarchy | Applied. Before a card: box, Generate (primary, enabled once the box has text), Surprise me, Advanced (closed), Cancel. The test panel shows only in the generated card or inside Advanced. The bottom Save shows only while Advanced is open. Once a card exists, Generate becomes secondary "Generate again". |
| 3 | P1 "Keep editing" contrast | Applied. `.banner button.primary` keeps the primary ink (fix the specificity in `styles.css`). |
| 4 | P2 sentence in two places | Applied. Advanced's sentence field uses the same label as the box ("What should Hearthguard watch for?"). Editing the box after a card marks the card "Out of date. Generate again to update it." and disables its Save. Generate again over edits made in Advanced keeps those edited fields (only fields the user didn't touch are replaced). |
| 5 | P2 generating state | Applied. The button uses `aria-disabled` while busy, so focus stays on it. A placeholder card says "Gemini is drafting your rule…" (role=status). The previous card stays until the new one arrives. Focus moves to the new card's heading. |
| 6 | P2 collection rows names only, silent Add | Applied. Each row gets the same one-line summary as the Surprise card. After Add, the drawer returns to the list with "Added <name>." in the status banner. |
| — | Cancel skips the discard guard | Applied: Cancel goes through the same "Discard your changes?" check as Back. |
| — | "Every rule… already in use." shown on the Custom tab | Applied: removed there (stays on the collection tab). |
| — | "Enabled" switch on a new rule | Applied: hidden for new rules (they save enabled). |
| — | `.rule-describe` padding lost | Applied: `.field.rule-describe` padding. |
| — | No keyboard shortcut | Applied: Ctrl/Cmd+Enter in the box runs Generate. |
| — | Card shows "→ push · siren" shorthand | Applied: the card uses the long action wording ("Push to phones, siren on the hub"). |
| — | Segmented tabs leave half the width empty | Turned down: the P78 look is frozen for P19. |
| — | "Drafted in the cloud." as plain text instead of a badge | Turned down: the card already carries the where-badge, so a second one adds noise. |
| — | Card "When …" grammar depends on the model | Turned down: it depends on the model's output. The existing `lowerFirst` is enough before the deadline. |
| — | Fold summary line inside Advanced | Turned down: the label "Advanced" is the owner's call. |
| Q1 | Drop the collection tab? | Turned down: the owner kept the tabs (Custom first). |
| Q2 | Local fallback card on failure | Turned down: issue 1's fix (sentence carried into an open Advanced) covers recovery with less new UI. |
| Q3 | Drop the bottom Save | Partly applied: it shows only with Advanced open (issue 2). |

### Collection summaries (builder's data)

A map in `web/src/ui/hub/rules/` keyed by built-in id, with one plain sentence each, used by the Surprise card, the collection rows and "Make it my own". For example:
- `stove-left-on`: "A stove burner is on and nobody has been in the room for a while."
- `glass-breaking`: "Glass breaking, or a loud crash."
- `call-for-help`: "Someone calling for help."

Every built-in id needs an entry, with a test that checks this.

## Left to the builder

- Component split (for example a `SurpriseCard`, a shared `RuleSummaryCard`) and the exact copy of the summaries.
- How the touched-field tracking for "Generate again" is stored.
- Tests: each owner change, each applied fix (component tests in the existing `*.test.tsx`), and the summaries map.

## Done when (from the item)

- The critique exists (`docs/design/p88/critique.md`) and each update is applied or turned down above.
- The four owner changes ship.
- `cd web && npm test` passes; the flow is checked in Chrome on the hosted demo once the owner approves the deploy.
