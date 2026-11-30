# P97: Hub header fits a phone (design)

Approved by the owner 2026-11-30. Item: `docs/queue/items/P97-hub-header-fits-a-phone-no-sideways-scr.md`.

## Intent

On a 390px phone the hub page scrolls sideways (the document is 541px wide), including for a judge who opens the guest demo hub on a phone. Fix it with a small, phone-only change before the 2026-11-30 14:00 PT deadline.

## What was measured (hosted, 390x844, guest demo, sound off)

- The header wraps; the status bar (`.hub-statusbar`, `flex: 1 1 0`) ends up in a 107px column beside the "No Gemini Nano" pill (`.hub-controls`), so "Nothing is being watched yet." wraps over three lines.
- Inside that column the "Sound is off in this tab. Turn sound on" chip (`.status-sound`, `white-space: nowrap; flex: none`) is 286px and overflows to x=541.
- The root cause is the narrow column; the chip's no-wrap rule turns it into page width.

## Goals / non-goals

- Goal: no horizontal scroll at 390x844; chip readable with "Turn sound on" visible and tappable.
- Non-goals: no copy change, no change above 480px, no change to the header's other controls.
- Anti-goal: an ellipsis that hides "Turn sound on".

## Approaches

1. **Chosen:** at `max-width: 480px`, give `.hub-statusbar` its own full-width row (`flex-basis: 100%`) and let `.status-sound` wrap (`white-space: normal`, can shrink, no max-height) as a safety net. The full chip fits on one line in about 366px.
2. Ellipsis on the chip: hides the action the chip exists for; turned down.
3. Shorter phone copy: leaves the 107px column and the three-line headline; turned down.

## Design

- CSS only, in `web/src/ui/hub/hub.css`: a `@media (max-width: 480px)` block with the two rules above (the shared breakpoint in `web/src/styles.css`).
- Run Impeccable's `adapt` (owner's decision) on the hub header at 390px; apply its small in-scope findings, record each as applied or turned down here.
- Test: a CSS test that the phone block exists with those rules (pattern of existing CSS tests in `web/`, if any; else a vitest reading the file).
- Verify with Playwright: local build at 390x844 (scrollWidth = 390) and 1280x800 (unchanged), then hosted after landing on master and deploying from master.

## Impeccable findings

`adapt` run 2026-11-30 on the hosted hub (guest demo, sound off) with the branch CSS injected, 390x844 and 1280x800. No PRODUCT.md or DESIGN.md; the incumbent code and P43/P78 phone rules were the context.

1. **Status line squeezed to 107px beside the model pill** (the root cause): **applied**, own full row on phones; page width 541 -> 375 (viewport minus scrollbar), headline on one line.
2. **"Turn sound on" was a 30px tap target** while the header's other phone controls are 44px (P43, P78): **applied**, `min-height: 44px; margin-block: -7px` on phones; the chip stays 31px tall.
3. Checked, no change needed: a long alarm headline wraps inside 390px (no overflow); with sound on (no chip) the row holds only the headline; at 1280x800 the chip and status bar measure the same with and without the rule.
4. **The compact path of light in laptop mode** (raised by the final review): measured with injected laptop-mode markup at 390px, the real "How it decided" button and 4-digit counts widened the page to 391px. **Applied:** on phones `.path-compact .path-row` wraps (start-aligned), so the button drops under the counts; page back to 375.

## Left to the builder

Exact selectors and test placement; whether the headline needs a tweak once it has the full row.

## Chain instructions

- When reaching superpowers:finishing-a-development-branch, run `/pick done P97` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip superpowers:using-git-worktrees).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-30-p97-hub-header-phone-design.md` in place of `superpowers:writing-plans`.
