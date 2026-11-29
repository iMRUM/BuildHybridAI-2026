# P88 critique: "+ New rule" flow (rules drawer)

2026-11-29. Impeccable critique, dual-agent (A: design review, B: detector and browser). Reviewed live on hosted `hearthguard-2026` (guest demo) at 1440x900 and 1280x800, plus source. The generated card was reviewed from source only: the Playwright Chromium failed App Check, so Generate errored.

## Heuristics (21/40, Acceptable)

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of status | 2 | Only "Writing…" for up to 30 s; Add gives no confirmation; disabled Save with no reason |
| 2 | Match real world | 3 | "Cooldown", "Severity: Info", the card's "→ push · siren" shorthand; hub card says "Off" where the drawer says "collection" |
| 3 | User control | 2 | Cancel discards typed text without the guard Back has; regenerating overwrites edits in the fold |
| 4 | Consistency | 2 | Two Save buttons, two sentence fields with two labels; secondary "Write it for me" vs an amber disabled Save |
| 5 | Error prevention | 2 | Save offered before a rule exists; "Enabled" switch on a new rule |
| 6 | Recognition | 2 | Collection rows are names only; after a failure the sentence must be retyped |
| 7 | Flexibility | 2 | No Ctrl/Cmd+Enter to generate |
| 8 | Minimalism | 2 | Before a draft: box + fold + empty test panel + disabled Save + Cancel |
| 9 | Error recovery | 2 | A network or App Check failure says "Try rephrasing"; "fill in the form" points at a folded, empty field |
| 10 | Help | 2 | The live example helps; the Look/Listen explanation is hidden in the fold |

## Specificity verdict

Product-specific: a drawer over a running hub, a live-scene example, where-decided badges. The pre-draft state reads as a generic form, and a failure falls back to a form with nothing carried over.

Detector: 0 findings in `web/src/ui/hub/rules` (CLI). The in-browser overlay found nothing inside the drawer (one low-contrast "Off" in the hub card behind it, one straggler typesetting note). A manual check found a real contrast bug the detector missed: "Keep editing" (`.banner button` overriding `button.primary`, `styles.css:240`) is cream on amber, about 1.7:1.

## Priority issues

1. **[P1] A failed generation is a dead end.** It names the wrong cause, the sentence is not carried into the form, and the form stays folded. Fix: on failure, copy the sentence into the form's detect and name, open Advanced, and word the message by cause.
2. **[P1] Pre-draft hierarchy.** A disabled amber Save and a dead test panel outrank Generate. Fix: before a draft, show only the box, Generate (primary), Surprise me, Advanced and Cancel. The test panel lives in the card (or in Advanced once a sentence exists). The bottom Save shows only with Advanced open.
3. **[P1] "Keep editing" contrast about 1.7:1** (any `.primary` inside a `.banner`). Fix: scope the `.banner button` colour so `.primary` keeps its ink.
4. **[P2] Two sources of truth for the sentence.** The card goes stale when the box changes; regenerating overwrites edits in the fold. Fix: one sentence label; mark the card out of date when the box changes.
5. **[P2] Generating state.** No reassurance, focus lost (disabled button), card cleared. Fix: keep focus (`aria-disabled`), a drafting placeholder, focus the card heading on arrival.
6. **[P2] Collection rows are names only; Add is silent.** Fix: a one-line summary per row; an "Added X" confirmation.

## Persona red flags

- **First-timer:** the label changes inside the fold; "Advanced" reads as not-for-me even when it is the way out after a failure; jargon.
- **Keyboard / screen reader:** focus dropped on Generate; the card is not focused when it arrives.
- **Stress tester:** Cancel bypasses the discard guard; stale card; "Every rule in the collection is already in use." shows on the Custom tab.
- **Homeowner:** the card's actions are in shorthand; new rules default to Info; Save ends with no confirmation.
- **Judge (under a minute):** opened on the collection tab; an App Check failure dead-ends; Surprise me should reach a saved rule in two clicks.

## Minor observations

- `.rule-describe` padding is lost to `.field` `padding: 0` (the label sits flush to the tinted panel).
- The placeholder reads like typed text.
- The segmented tabs leave the right half empty.
- "Drafted in the cloud." is plain text where a where-badge belongs.
- The card's "When …" grammar depends on the model's wording.
- The test panel shows a camera select and a disabled Test now before anything exists.

## Questions to consider

1. With Custom as the default plus Surprise me, does the collection tab still earn its place, or does it become a line under the box?
2. Should a failed Generate fall back to a local card (all cameras, push) instead of the full form?
3. Is the bottom Save needed once every new rule ends as a card?

## After

2026-11-29, local dev server (guest demo, Chrome with Gemini Nano): `after/01-pre-draft` … `after/09-added`. Pre-draft hierarchy, Surprise card, Make it my own, Ctrl+Enter, drafting placeholder, the generated card with long actions, the stale card, Advanced with one Save and no Enabled switch, the Cancel guard with a readable "Keep editing", collection summaries and the "Added …" notice all behave as specified. Not shown live: the unreachable-model path (covered by tests).

## Disposition

Each suggested update is applied or turned down in the P88 spec (`docs/superpowers/specs/2026-11-29-p88-new-rule-flow-design.md`).
