# P105 — Cooldown chooser in the new-rule Advanced fold (Impeccable)

Status lives in the index (`../README.md`), not here.

## Why

In the new-rule form's Advanced fold, the cooldown is a bare "Cooldown (seconds)" number box that starts at 30 s whatever the alert type. People should not have to think in seconds. The owner asked (2026-11-30) for a cooldown duration chooser there: a default duration for the rule's alert type (severity: Critical, Warning, Info), or a custom duration.

## Sources

- `web/src/ui/hub/rules/CustomEditor.tsx` (the Advanced fold, `rule-cooldown` input)
- `web/src/ui/hub/rules/draft.ts` (`newDraft` with `cooldownSec: 30`, `cooldownError`)
- `web/src/ui/hub/rules/BuiltinEditor.tsx` (the same cooldown input for built-ins)
- `web/src/rules/model.ts` (`validateCooldown`, `MAX_COOLDOWN_SEC`) and `web/src/rules/builtins.ts` (built-in cooldowns: critical 120-300 s, warning 120-1800 s)
- P88 (the new-rule flow redesign) for the fold and its copy

## Decided

- The chooser lives in the Advanced fold of the new-rule form: "Default for this alert type" (follows severity) or a custom duration.
- The UI work goes through Impeccable (owner's standing rule for UI items).
- The stored `cooldownSec` stays in seconds; no data-model change.

## Open question

What default does each severity get, and does the default follow when the user later changes severity? Does BuiltinEditor get the same chooser? What shape does the custom input take (presets, or minutes and seconds)?

## Done when

- A new custom rule's Advanced fold shows the chooser; its default follows the chosen alert type and shows the duration in words.
- Custom accepts a duration inside the existing 0 to `MAX_COOLDOWN_SEC` limit, and the saved rule has the right `cooldownSec`.
- Editor tests cover the default, a severity change and a custom duration; the `web/` tests pass.
- An Impeccable critique and polish pass is done.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added via /add (owner asked; use Impeccable).
