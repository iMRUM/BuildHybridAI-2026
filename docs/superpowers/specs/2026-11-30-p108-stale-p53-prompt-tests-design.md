# P108: Fix stale p53 prompt tests (short design)

Approved by the owner 2026-11-30.

## Intent

`python3 -m unittest discover -s tools/clipgen -p 'test_*.py'` fails 2 of 97 tests
(`test_p53_prompts`: `test_round1_floor_and_distinct_total`, `test_round3_extends_every_rule`,
both on `classroom-collapsed`). A clipgen suite that is always red hides real failures.

## Cause (the item's open question)

No rule was renamed. P92 (commit `9a048b9`) **added** the rule `classroom-collapsed` to the shared
`tools/harness/clips/custom-rules.json`. The P53 tests loop over every rule in that file and require P53
prompts for each. The classroom rule's clips come from P84/P92, not P53, so `p53_prompts.RULES` rightly has
no entry for it. The test is stale, not the generator.

## Goals / non-goals

- Goal: the clipgen suite passes, without weakening the P53 checks.
- Non-goal: changing `p53_prompts.py`, `prompts.json` or anything the Pi generates.
- Constraints: no billed calls, no hosted deploy.

## Approaches

1. **Test keys on the generator's rules (picked).** The floor and round-3 loops iterate `p53_prompts.RULES`;
   a new test asserts every P53 rule id exists in `custom-rules.json`. Keeps every P53 guarantee; new
   rules from other items no longer break P53.
2. Add classroom prompts to `p53_prompts.py`. Rejected: changes P53's output and the Pi's generation set.
3. Exclude `classroom-collapsed` by name in the test. Rejected: the next added rule breaks it again.

## Design

In `tools/clipgen/test_p53_prompts.py` only:
- `test_round1_floor_and_distinct_total` and `test_round3_extends_every_rule` loop over `p.RULES`.
- New `test_p53_rules_are_known`: `set(p.RULES) <= set(RULES)`.

## Done when

`python3 -m unittest discover -s tools/clipgen -p 'test_*.py'` passes with no failures.

## Process

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P108` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
