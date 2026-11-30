# P105: Cooldown chooser in the rule form (short design)

Item: `docs/queue/items/P105-cooldown-chooser-in-the-new-rule-advanc.md`

## Intent

The custom-rule form asks for "Cooldown (seconds)" in a bare number box that starts at 30 s whatever the alert type. People should not think in seconds. The owner asked (2026-11-30) for a chooser: the default for the rule's alert type, or a custom duration, always shown in words.

## Goals / non-goals

- Goal: in the custom-rule form's cooldown field (Advanced fold for a new rule; the same form when editing a custom rule), choose "Default for <alert type>: <duration in words>" or "Custom" with a number and a unit.
- Goal: the default follows the alert type while Default is chosen.
- Non-goal: built-ins (`BuiltinEditor`) keep their own tuned cooldowns and their current input.
- Non-goal: no data-model change; `cooldownSec` stays seconds, 0 to `MAX_COOLDOWN_SEC` (86 400).
- Anti-goal: a saved rule's cooldown changing without the user choosing it (existing rules keep their stored value).

## Decided (owner)

- Defaults per alert type: **Critical 1 minute, Warning 5 minutes, Info 30 minutes** (in `cooldownSec`: 60, 300, 1800).
- Shape: **two radios** (approach A):
  ```
  Cooldown
  (•) Default for Warning: 5 minutes
  ( ) Custom   [ 10 ] [minutes ▾]
  ```
  The number and unit are only active under Custom. The Default line reads as words and updates with the alert type.
- UI goes through Impeccable (critique and polish pass after it works).

## Approaches considered

- **A. Two radios (chosen):** clearest about which rule applies; a little taller, fine inside "Advanced".
- B. One select with Default, presets and "Custom…": compact, but the default is hidden until opened.
- C. Preset chips: quick taps, crowded on a phone, duplicates the default.

## Behaviour (my calls, owner may correct)

- A new rule starts on Default; its `cooldownSec` is the Info default (1800 s) because new drafts start as Info.
- On Default, changing the alert type sets `cooldownSec` to that type's default. On Custom, it stays.
- Switching Default to Custom pre-fills the custom box with the current duration in the largest unit that divides it exactly (300 s shows 5 minutes).
- Custom unit choices: seconds, minutes, hours. Total must be a whole number of seconds from 0 to 86 400; errors use the existing cooldown error path, worded in plain terms.
- Opening an existing rule: Default when its `cooldownSec` equals its alert type's default, else Custom with the value shown in the largest exact unit.
- Rule writer: its 30 s fallback means "not stated". When the sentence states no cooldown, the draft takes the alert type's default (so the form shows Default); a stated cooldown lands as Custom. The prompt line saying "30 unless..." is updated to match.
- The rule card and any other place that prints a cooldown use the same duration-in-words helper.
- Consequence the owner accepted: a writer-drafted Info rule such as "cat on the counter → bark" now repeats at most every 30 minutes by default.

## Left to the builder

Helper names and where they live (likely `web/src/rules/model.ts` for the per-type default map and a duration formatter), test layout, Impeccable's styling decisions.

## Done when (from the item)

- The chooser shows; the default follows the alert type and shows the duration in words.
- Custom accepts 0 to 86 400 s; the saved rule has the right `cooldownSec`.
- Editor tests cover the default, an alert-type change and a custom duration; `web/` tests pass.
- Impeccable critique and polish pass done.

## Chain instructions

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P105` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-30-p105-cooldown-chooser-design.md` in place of `superpowers:writing-plans`.
