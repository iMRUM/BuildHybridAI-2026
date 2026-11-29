# P96 README and architecture wording minors Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make six claims in `README.md` and `docs/architecture.md` match the code and evidence.

**Architecture:** Edit sentences in place, and add one note under the README's P69 table. No app code.

**Tech Stack:** Markdown; `tools/check-doc-links.sh`.

**Spec:** `docs/superpowers/specs/2026-11-29-p96-readme-architecture-minors-design.md`

## Global Constraints

- Docs only, no app code.
- Every claim matches its source file (the spec names each one).
- `bash tools/check-doc-links.sh README.md docs/architecture.md` exits 0.

## Review Focus

- The same claim repeated elsewhere and left stale (the mermaid label, the AI table, Features): grep for "5 frames", "boxes", "critical", "Java" after editing.
- Mermaid labels must still render, so keep `<br/>` and the quoting intact.

---

### Task 1: All six wording fixes

**Files:**
- Modify: `README.md` (How the hybrid works step 3 and its cost paragraph; AI table row "Cloud confirmation"; Features, alerts line; Accuracy, under the P69 table; Setup, "You need")
- Modify: `docs/architecture.md` (From a frame to an event, step 6)

- [ ] **Step 1:** Frames. README step 3 and architecture step 6: "the newest frame for fire and stove, or up to 5 frames for falls and custom rules".
- [ ] **Step 2:** Architecture step 6: "`confirmInCloud` (every built-in, and custom rules that ask for it)".
- [ ] **Step 3:** The note under the P69 table: P53's 59 / 49 comes from 1 repeat on 2026-11-22; P69's shipped 60 / 51 pools 2 repeats on 2026-11-23. Same model and prompt v5, separate scoring runs.
- [ ] **Step 4:** The README cost sentence adds "about $0.004 a minute with Nano vs $0.013 without, while clips loop" and the 3.7 vs 1.5 min session lengths.
- [ ] **Step 5:** Boxes are only for cameras whose hub tile has boxes on: the README AI table row, Features (alerts), architecture step 6.
- [ ] **Step 6:** "Java 21 or later for the Firebase emulators".
- [ ] **Step 7:** Run `bash tools/check-doc-links.sh README.md docs/architecture.md`. Expected: exit 0. Grep for the Review Focus terms.
- [ ] **Step 8:** Commit `docs(P96): README and architecture match the code`.
