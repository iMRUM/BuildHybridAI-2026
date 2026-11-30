# P114 Reposition for any place Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reword Hearthguard's visible copy and docs from "home monitor for a household caregiver" to "a private AI camera for any place you care about", custom rules first.

**Architecture:** Copy-only change. An Impeccable `clarify` pass fixes the final wording in a table; the strings are then edited in place in the React components, with the tests that pin them; then the docs. No code identifiers, routes, layouts or AI prompts change.

**Tech Stack:** Vite + React + TypeScript, Vitest (`cd web && npm test`), Impeccable skill.

**Spec:** `docs/superpowers/specs/2026-11-30-p114-reposition-any-place-design.md`

## Global Constraints

- Vocabulary (owner, 2026-11-30): privacy "home" → **your devices**; "Household" (screen, menu) → **People**; "All quiet at home." → "All quiet."
- Pitch: **Turn any phone into a camera and tell it what to watch for.** Second line: "A private AI camera for any place you care about: a kitchen, a beach, a field, a classroom."
- Keep: name Hearthguard, mark, routes (`/household`), identifiers (`household`, `HouseholdScreen`, `stayed-home`), built-in home rules and the "At home" demo group, the privacy promise and the on-device vs cloud proof.
- Brief §1 voice: sentence case, plain verbs, no all-caps, never surveillance-sounding.
- Out of scope: AI prompt text in `web/src/inference/**` and `web/src/checkin/**` (changing it moves the accuracy numbers). Record as follow-up.

## Review Focus

1. Plural/singular counters in `HybridPanel` ("1 frame left your devices, with a reason" vs "2 frames left your devices, all with a reason"), in both the summary (lines ~33-40) and the visible panel (~149-192): tests for n=1 and n=2.
2. A guest (demo) user never sees a People link (unchanged gate `!user.isAnonymous`); keep the existing App/Layout test passing.
3. The join screen heading with an owner name ("Join <name>'s …") still renders with the name; test asserts the new heading with a name.
4. Error messages from `household/members.ts` and `household/errors.ts` reach users: none may still say "household".
5. The privacy line must stay true: frames do leave the laptop for cloud checks; "unless something is probably wrong" keeps that qualifier.

---

### Task 1: Impeccable clarify pass and copy table

**Files:**
- Create: `docs/design/p114-copy.md`

- [ ] **Step 1:** Invoke the `impeccable:impeccable` skill with command `clarify` on these screens' copy: sign-in pitch (`web/src/auth/SignIn.tsx:82-84`), `FirstScreenFooter.tsx:12`, mode picker (`ui/shell/modes.ts`, `ModePicker.tsx`), demo picker intro (`demo/DemoCameraPicker.tsx:103-110`), hub (`hubState.ts:132`, `HybridPanel.tsx`, `RulesCard.tsx:29`, `DigestCard.tsx:219`, `HubScreen.tsx:110`, `rules/CustomEditor.tsx:332`), `ui/shell/Layout.tsx:16-18,108`, household (`HouseholdScreen.tsx:121,129,203,218`, `JoinScreen.tsx:~100-170`, `household/members.ts:57-67`, `household/errors.ts:5-6`), alerts (`AlertDetail.tsx:112,253`, `Countdown.tsx:105`), `sources/rtsp.ts:29` (keep "home network": it is literal). Give it the Global Constraints as fixed.
- [ ] **Step 2:** Write `docs/design/p114-copy.md`: one table, columns file:line | before | after. Every string listed above appears (unchanged ones marked "keep").
- [ ] **Step 3:** Commit `docs(P114): copy table from Impeccable clarify`.

### Task 2: Apply the copy in the app

**Files:** every file in Task 1's table, plus the tests that pin them: `src/ui/shell/FirstScreenFooter.test.tsx`, `src/ui/hub/hubState.test.ts`, `src/ui/hub/components.test.tsx`, `src/ui/hub/HubScreen.test.tsx`, `src/ui/hub/digest/DigestCard.test.tsx`, `src/ui/household/JoinScreen.test.tsx`, `src/ui/household/HouseholdScreen.test.tsx`, `src/ui/alerts/alerts.test.tsx`, `src/App.test.tsx`, `src/demo/DemoCameraPicker.test.tsx`, `src/demo/catalog.test.ts`, `src/inference/router/stats.test.ts`, `src/inference/router/router.test.ts`.

- [ ] **Step 1: Update the tests first** to assert the table's "after" strings (including Review Focus 1-4: HybridPanel n=1 and n=2, join heading with a name, a members.ts message has no "household").
- [ ] **Step 2:** `cd web && npx vitest run <those files>` → FAIL on the new strings.
- [ ] **Step 3:** Edit the strings in the source files exactly per the table.
- [ ] **Step 4:** `cd web && npm test` → all pass; `cd web && npx tsc -b` → no errors. Then `grep -rnE "left the home|stay home|at home\.|Household ready|>Household<|'s household" web/src --include=*.tsx --include=*.ts | grep -v test` → only intentional "keep" lines.
- [ ] **Step 5:** Commit `feat(P114): reword the app for any place you care about`.

### Task 3: Docs: PRODUCT.md, brief, README

**Files:** `PRODUCT.md`, `docs/design/brief.md`, `README.md`

- [ ] **Step 1:** `PRODUCT.md`: rewrite Users (primary: anyone with a place they care about, a home, a beach, a field, a classroom; the caregiver is one persona; second contact and judges stay), Product Purpose (pitch first; custom rules; fire and cat as two of the stories), Positioning (hybrid and privacy unchanged, "never leaves your devices unless…").
- [ ] **Step 2:** `docs/design/brief.md`: add "Amended 2026-11-30 (owner, P114)" under §1: audience is any place you care about; the lamplit look stays; UI vocabulary per Global Constraints.
- [ ] **Step 3:** `README.md`: bold opener = pitch + one sentence (custom rules, any phone, Gemini Nano + cloud via Firebase AI Logic); "Why it exists" leads with custom rules (rubber duck, waves, cat), the friend's fire as one paragraph; smoke-detector note and privacy section stay; "Try it" step 2 says "your own temporary demo" without "household".
- [ ] **Step 4:** `bash tools/check-doc-links.sh` → passes.
- [ ] **Step 5:** Commit `docs(P114): PRODUCT, brief and README for the any-place pitch`.

### Task 4: Close, land, deploy

- [ ] **Step 1:** `/pick done P114` (Log, knowledge log with the out-of-scope prompt follow-up, index), then finishing.
- [ ] **Step 2:** After it is on master: `cd web && npm run build`, deploy hosting from master (memory: deploy hosting from master only), then fetch the live bundle and grep it for "Turn any phone into a camera" and absence of "Pictures stay home".
