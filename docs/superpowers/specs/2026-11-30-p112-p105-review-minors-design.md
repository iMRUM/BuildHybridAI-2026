# P112 — P105 review minors (design)

Item: `docs/queue/items/P112-p105-review-minors.md`. Size: a small change.

## Intent

Close the five minors from P105's final review in the cooldown chooser and the
plain-English rule writer: rough edges for a screen-reader user, odd typed input,
and a phrasing the writer misreads. The main path (Default follows the alert type,
Custom saves the right seconds, a stated cooldown lands as Custom) must not change.

Non-goals: no new stored fields, no `firestore.rules` change, no hosted deploy, no
visual redesign of the chooser.

## Approaches

- **Chosen: targeted fixes inside the three files** (`CooldownChooser.tsx`,
  `rules/duration.ts`, `writeRule.ts`), each driven by a RED-then-GREEN test.
- Store a `cooldownMode` per rule (would let item 5 open old rules on Custom):
  rejected by the owner (2026-11-30); needs `firestore.rules`, a hosted deploy, and
  overlaps P125's hosted claim.
- Always open saved rules on Custom: rejected; Default would never survive a
  save-and-reopen.

## Design

1. **Live error.** An always-mounted `aria-live="polite"` region under the Custom
   row holds the cooldown error text (empty when there is no error, or under
   Default). The input keeps `aria-invalid` and `aria-describedby` pointing at it
   while the error shows. Test: the live region exists before any error and gets
   the error text after typing an invalid amount.
2. **Plain decimals only.** `toSeconds` accepts only `^\d+(\.\d*)?$|^\.\d+$`
   (after trimming); `"1e3"`, `"0x10"`, `"Infinity"`, `"-1"`, `"+5"` return null.
   `choiceError` uses the same check, so such input shows "Enter a number of
   <unit>, 0 or more." and not "Use whole seconds." Tests in `duration.test.ts`
   and the chooser tests.
3. **"every hour", "every half hour".** `STATED_COOLDOWN` also matches
   "every <unit>" with no number (counts as 1) and "every half hour" / "every half
   an hour" (1800 s). With the model's default 30, these now land as a stated
   Custom cooldown. Tests in the writeRule tests.
4. **No ref writes during render.** The last-custom memory is written only in the
   Default radio's change handler: when the user leaves Custom, it remembers the
   current custom `value` (whether the user typed it or the parent supplied it, e.g.
   the writer filling a stated cooldown). Seeded once from the initial value.
   Behaviour is unchanged. Tests: the existing "custom survives a trip through
   Default" stays green, and a new test checks that a parent-supplied Custom
   (rerender with a new value) is what Custom shows after Default and back.
   Note on *Done when*: this is a refactor with no visible change, so no
   behaviour test can fail first against today's code. The RED step is the
   parent-supplied test run against a handler-only first draft that remembers
   only what the user typed; it fails there and passes once the Default handler
   saves the current value.
5. **Rules at their type's default: kept as is** (owner, 2026-11-30). A saved rule
   whose seconds equal its type's default opens on Default and follows Severity;
   the form shows the value, so any move is visible. No code change; the existing
   `choiceFor` tests cover it.

Finish item 1 with Impeccable `harden` on the chooser (owner: UI items get the
fitting Impeccable command).

## Done when

- Items 1-4 each have a test that failed first and now passes; item 5 decided (kept).
- `cd web && npm test` passes; `npx tsc --noEmit -p web` clean.

## Chain rules

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P112` first.
- You are already in this item's isolated worktree. Do not create another worktree
  (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke
  `super2powers:plan-execute docs/superpowers/specs/2026-11-30-p112-p105-review-minors-design.md`
  in place of `superpowers:writing-plans`.
