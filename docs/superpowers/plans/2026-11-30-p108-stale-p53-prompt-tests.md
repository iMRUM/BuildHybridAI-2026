# P108 Stale P53 Prompt Tests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the clipgen suite pass by keying two P53 tests on the rules P53 generates, not every rule in the shared rule file.

**Architecture:** Test-only change in `tools/clipgen/test_p53_prompts.py`. The generator, `prompts.json` and the Pi's output stay untouched.

**Tech Stack:** Python 3 `unittest`.

**Spec:** `docs/superpowers/specs/2026-11-30-p108-stale-p53-prompt-tests-design.md`

## Global Constraints

- No billed calls, no hosted deploy.
- Do not change `tools/clipgen/p53_prompts.py`, `tools/clipgen/prompts.json` or anything the Pi generates.

## Review Focus

- A P53 rule removed or renamed in `custom-rules.json`: must still fail (new `test_p53_rules_are_known`, Task 1).
- A future rule added to `custom-rules.json` by another item: must not break P53 tests (covered by looping `p.RULES`).
- None further: the change is test-only.

---

### Task 1: Key P53 tests on the generator's rules

**Files:**
- Modify: `tools/clipgen/test_p53_prompts.py`

**Interfaces:**
- Consumes: `p53_prompts.RULES: dict[str, dict]` (rule id -> config); test-module `RULES` (ids from `tools/harness/clips/custom-rules.json`).

- [ ] **Step 1: Add the failing-on-drift test** `test_p53_rules_are_known`: `self.assertLessEqual(set(p.RULES), set(RULES))`. It passes today; confirm it fails by temporarily checking against `set(RULES) - {"turtle-hatched"}` mentally, i.e. the assertion is a subset check.
- [ ] **Step 2: Change the loops** `for rid in RULES:` to `for rid in p.RULES:` in `test_round1_floor_and_distinct_total` and `test_round3_extends_every_rule`.
- [ ] **Step 3: Run** `python3 -m unittest discover -s tools/clipgen -p 'test_*.py'`. Expected: `Ran 98 tests`, `OK`.
- [ ] **Step 4: Commit** `fix(P108): P53 prompt tests check the rules P53 generates`.
