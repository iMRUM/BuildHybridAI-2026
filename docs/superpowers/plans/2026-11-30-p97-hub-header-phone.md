# P97 Hub Header Fits a Phone Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** At 390px the hub page has no sideways scroll; the "Sound is off" chip stays readable with "Turn sound on" visible.

**Architecture:** One phone-only CSS block in `web/src/ui/hub/hub.css`, pinned by a CSS-reading vitest in the existing `critiqueFixes.test.tsx` style, then an Impeccable `adapt` pass and Playwright checks.

**Tech Stack:** CSS, Vitest, Playwright MCP, Impeccable.

**Spec:** `docs/superpowers/specs/2026-11-30-p97-hub-header-phone-design.md`

## Global Constraints

- Breakpoint `max-width: 480px` (the shared phone breakpoint in `web/src/styles.css`).
- No copy change; nothing changes above 480px.
- No ellipsis on the chip.
- Hosting deploys from master only, after landing.

## Review Focus

- Sound already on (no chip): the status row must still look right at 390px (headline gets the full row). Checked in Task 2 by removing the chip in the page.
- An alarm headline (long red text) at 390px must wrap, not overflow: the full row plus existing `min-width: 0` covers it; checked in Task 2 by setting a long headline in the page.
- The compact path of light (`.path-compact`, `nowrap`) when cameras are watching: must fit in the full row at 390px; checked in Task 2 after starting a demo camera if feasible, else noted.
- 481px+ unchanged: checked at 1280x800 in Task 2.

---

### Task 1: Phone rule and its test

**Files:**
- Modify: `web/src/ui/hub/hub.css` (new `@media (max-width: 480px)` block after the `.status-sound` rules)
- Test: `web/src/ui/hub/hubPhone.test.ts`

- [ ] **Step 1: Write the failing test** `hub header fits a phone (P97)`: read `src/ui/hub/hub.css`; find a `@media (max-width: 480px)` block whose body matches `/\.hub-statusbar\s*\{[^}]*flex-basis:\s*100%/` and `/\.status-sound\s*\{[^}]*white-space:\s*normal/`.
- [ ] **Step 2:** `npx vitest run src/ui/hub/hubPhone.test.ts`, expect FAIL.
- [ ] **Step 3: Implement** the block: `.hub-statusbar { flex-basis: 100%; }` and `.status-sound { white-space: normal; flex: 0 1 auto; min-width: 0; max-height: none; }`.
- [ ] **Step 4:** run the test, expect PASS; then `npm test` (all `web/` tests) and `npx tsc --noEmit`, expect PASS.
- [ ] **Step 5: Commit** `fix(P97): hub status line takes its own row on phones`.

### Task 2: Impeccable adapt and checks

- [ ] **Step 1:** run `impeccable:impeccable` `adapt` on the hub header at 390px, with the new CSS injected into the hosted hub via Playwright. Apply small in-scope findings in `hub.css`; record each in the spec's "Impeccable findings" section as applied or turned down.
- [ ] **Step 2:** Playwright on hosted `/hub` (guest demo) with the branch CSS injected: at 390x844 `document.documentElement.scrollWidth === 390`, chip and "Turn sound on" inside the viewport; Review Focus cases above; at 1280x800 the layout matches before (screenshot compare by eye).
- [ ] **Step 3:** commit any changes; after landing on master and deploying from master, repeat Step 2 on the live bundle without injection.
