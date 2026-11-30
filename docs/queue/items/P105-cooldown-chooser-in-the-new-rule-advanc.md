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
- 2026-11-30: done. Spec `docs/superpowers/specs/2026-11-30-p105-cooldown-chooser-design.md`, plan `docs/superpowers/plans/2026-11-30-p105-cooldown-chooser.md`, critique `docs/design/p105-cooldown-chooser-critique.md` (screens in `docs/design/p105/`).
  - **What changed:** the custom-rule form's cooldown is a two-radio chooser: "Default for <type>: <duration in words>" (Critical 1 minute, Warning 5 minutes, Info 30 minutes; `DEFAULT_COOLDOWN_SEC` in `web/src/rules/model.ts`) or "Custom duration" (amount + seconds/minutes/hours, 0-24 h). Default follows Severity; Custom stays. Duration helpers in `web/src/rules/duration.ts`; chooser in `web/src/ui/hub/rules/CooldownChooser.tsx`. New rules start at 1800 s. The rule writer drafts the type default when the sentence states no cooldown, and returns `cooldownStated` so a stated one lands as Custom. Existing rules open on Default only when their seconds equal their type's default; stored values never change on their own. Built-ins unchanged.
  - **Impeccable:** dual-agent critique 28/40; owner approved all five fixes (keep typed value through Default, muted idle state instead of dead disabled inputs, equal labels, 36-40 px rows and pressing/typing in the box chooses Custom, unit-aware errors and singular units). Checked live (Vite + emulators) at 1440x900 and 390x844.
  - **Final review (fresh Opus reviewer):** 2 Important fixed with RED→GREEN tests: a stated cooldown equal to a default collapsed into Default; tabbing through the box switched to Custom (onFocus replaced by pointerdown/typing). Deferred minors: ref written during render (idempotent); cooldown error not live-announced; `toSeconds` accepts "1e3"/"0x10"; `STATED_COOLDOWN` misses "every hour"/"every half hour" (pre-existing); a pre-P105 rule exactly at its type default opens on Default and then follows Severity.
  - **Rulings:** custom radio named "Custom duration" (the drawer already has a "Custom" rule-kind radio); amount is a text input with decimal keyboard; radios use `--accent-line` (P43 3:1 token test); `npm ci` run in the worktree (no symlink).
  - **Tests:** `cd web && npm test` → 185 files, 2675 passed, 1 expected fail; `npx tsc --noEmit -p web` clean; `npm run test:texteval` 71 passed; `npm run build` ok. NodeScreen and one CustomEditor focus test flaked once each under the full parallel suite (untouched code, pass alone).
