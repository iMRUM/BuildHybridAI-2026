# P119 Switch off-state contrast Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every `input.switch` shows its off state at 3:1 or better in light and dark, via an outlined off track.

**Architecture:** One CSS change in the shared `input.switch` rule; the measured colour pairs go into `docs/design/contrast-pairs.json` (already checked by `src/ui/shell/contrast.test.ts`), and a stylesheet pin test keeps the outline from being dropped.

**Tech Stack:** Vite + React, plain CSS tokens, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-p119-switch-off-contrast-design.md`

## Global Constraints

- Fix only the shared `input.switch` rules in `web/src/styles.css`; no token value changes, no per-screen overrides.
- Off: track `background: var(--line)`, `box-shadow: inset 0 0 0 2px var(--muted)`, knob `var(--muted)`.
- On: track `var(--accent-line)`, `box-shadow: none`, knob `#fff`.
- Size stays 2.5rem x 1.4rem; focus ring and `:disabled` opacity 0.55 unchanged.
- Go through `/impeccable polish` for the UI pass (owner's standing rule).
- You are already in this item's isolated worktree. Do not create another worktree.
- Ask choices and approvals with `AskUserQuestion`. When reaching finishing, run `/pick done P119` first.

## Review Focus

- Keyboard focus on an off switch: the 2px focus outline (offset 2px) must stay distinct from the new inset ring (Task 2 screenshots it).
- Disabled off switch: the ring fades with opacity 0.55; acceptable (WCAG exempts disabled), but it must still look like a switch (Task 2 checks a disabled one if any screen shows one).
- Reduced motion: knob colour transition uses `--dur-fast`, which is 0ms under `prefers-reduced-motion` (no new test; token already pinned).
- Forced colours (Windows high contrast): `appearance: none` + box-shadow may vanish; add `@media (forced-colors: active) { input.switch { border: 1px solid CanvasText; } }` if Task 2 sees it disappear in Chrome's forced-colors emulation.
- Both themes via System and explicit `data-theme`: pairs are checked against `:root` and `:root[data-theme="dark"]` values by the existing contrast test.

---

### Task 1: Outlined off track, pinned by tests

**Files:**
- Modify: `web/src/styles.css:188-200` (the `/* Switch */` block)
- Modify: `docs/design/contrast-pairs.json` (append pairs)
- Create: `web/src/ui/shell/switch.test.ts`

**Interfaces:** none consumed or produced; CSS only.

- [ ] **Step 1: Append contrast pairs** to `docs/design/contrast-pairs.json` (names must keep the `light:` / `dark:` prefix so the twin check pairs them):

| name | fg | bg | min |
|---|---|---|---|
| `P119 light: muted switch off ring on card (UI)` | `#6b5845` | `#fffaf0` | 3 |
| `P119 dark: muted switch off ring on card (UI)` | `#b8a690` | `#241c15` | 3 |
| `P119 light: muted switch off ring on bg (UI)` | `#6b5845` | `#f6ecd9` | 3 |
| `P119 dark: muted switch off ring on bg (UI)` | `#b8a690` | `#1b1510` | 3 |
| `P119 light: muted switch off knob on line track (UI)` | `#6b5845` | `#e0cfb3` | 3 |
| `P119 dark: muted switch off knob on line track (UI)` | `#b8a690` | `#3a2e24` | 3 |

- [ ] **Step 2: Write the failing pin test** `web/src/ui/shell/switch.test.ts` (`// @vitest-environment node`, read `../../styles.css` like `focus.test.ts`). Extract each rule body with a helper `rule(selector)` that returns the text between `selector {` and the next `}`. Tests:
  - `"off switch has a 2px muted inset ring"`: `rule("input.switch")` matches `/box-shadow:\s*inset 0 0 0 2px var\(--muted\)/` and `/background:\s*var\(--line\)/`.
  - `"off knob is muted"`: `rule("input.switch::after")` matches `/background:\s*var\(--muted\)/`.
  - `"on switch is a filled accent-line track without the ring, white knob"`: `rule("input.switch:checked")` matches `/background:\s*var\(--accent-line\)/` and `/box-shadow:\s*none/`; `rule("input.switch:checked::after")` matches `/background:\s*#fff\b/`.

- [ ] **Step 3: Run it to verify it fails**

Run: `cd web && npx vitest run src/ui/shell/switch.test.ts src/ui/shell/contrast.test.ts`
Expected: switch.test.ts FAILs on the ring and knob; contrast.test.ts PASSes (new pairs already pass).

- [ ] **Step 4: Implement** in `web/src/styles.css`: add the inset ring to `input.switch`; set `input.switch::after` background to `var(--muted)` and transition `transform, background-color` over `var(--dur-fast) var(--ease-out)`; `input.switch:checked` gets `box-shadow: none`; `input.switch:checked::after` gets `background: #fff` beside its transform. Replace the comment above with the measured ratios (ring 6.50:1 light / 7.11:1 dark on card; knob 4.42 / 5.57 on track; on track 4.84 / 8.19 on card).

- [ ] **Step 5: Run the tests and verify they pass**

Run: `cd web && npx vitest run src/ui/shell`
Expected: all PASS.

- [ ] **Step 6: Commit**

```bash
git add web/src/styles.css web/src/ui/shell/switch.test.ts docs/design/contrast-pairs.json
git commit -m "fix(P119): outline the switch's off track so off meets 3:1"
```

### Task 2: Impeccable polish and rendered check

**Files:** possibly `web/src/styles.css` (polish fixes only, within the Global Constraints); screenshots to the scratchpad (not committed).

- [ ] **Step 1:** Run `/impeccable polish` scoped to `input.switch` in both themes; apply only fixes inside the spec (knob inset, forced-colors fallback).
- [ ] **Step 2:** Start the app against the emulators (`cd web && npm run dev` with the project's emulator setup) and, in Playwright, open Household (email alerts switch), the rules drawer (RuleRow switches) and the custom rule editor, plus the UI sounds switch; light and dark (`data-theme`), off and on, one focused by keyboard. Read computed `box-shadow`, `background-color` of the track and `::after` via `getComputedStyle` and confirm they equal the token values in the pairs above. Screenshot each.
- [ ] **Step 3:** Run `cd web && npm test` and `npx tsc -b` (or the repo's typecheck script). Expected: all pass.
- [ ] **Step 4:** Commit any polish change: `git commit -m "style(P119): polish switch off state"`.
