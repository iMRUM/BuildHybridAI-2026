# P64: Escalation recipients, cap and name order (short design)

Item: `docs/queue/items/P64-escalation-recipients-cap-and-name-order.md`. Size: a small change.

## Intent

Two minors from P60's final review:
1. An ack must never be blocked by a backend-written field. Today `isValidEvent` requires
   `escalationRecipients.size() <= 50`, while household members are uncapped. A larger map, written
   by the Admin SDK, would make every member's ack fail, because the event update rule re-validates
   the whole document.
2. The alert detail lists backup names in uid order, which looks arbitrary.

## Goals / non-goals

- Goal: acks always succeed regardless of the size of `escalationRecipients`.
- Goal: names in the alert detail are sorted by display name.
- Non-goal: any household member limit, any change to what the backend writes.

## Approaches (owner picked A, 2026-11-22)

- **A. Drop the size check, keep `is map`.** (Picked.) Clients can never change the field:
  `isPrimaryEventUpdate` and `isAckOnlyUpdate` both exclude it from `changed()`, and
  `isValidNewEvent` forbids it at create. So the size check guards nothing and can only block acks.
- B. Backend writes at most 50 entries. This drops outcomes for later backups and keeps a limit with no purpose.
- C. Cap members at `acceptInvite`. This adds a new product limit and a new UI error for a state no household reaches.

## Design

- `firestore.rules`: in `isValidEvent`, the `escalationRecipients` clause becomes "absent, null, or a map".
  Update the field comment near line 86 (drop "at most 50 entries", say why there is no cap).
- Rules test (`npm --prefix web run test:rules`): an event seeded with a 60-entry `escalationRecipients`
  map (Admin/seeded write) is still acknowledged by a member, primary and secondary. The existing
  tests that clients cannot write the field must keep passing.
- `web/src/ui/alerts/escalation.ts` `fromRecipients`: order uids by display name
  (`localeCompare`, case-insensitive via `sensitivity: "base"`, uid as tie-break). Unnamed uids sort
  last; `joinNames` already puts them last. Unit test: recipients whose uid order differs from name order
  produce "Dana and Sam", including the partial and unreached groups.
- Deploy: rules changed, so deploy Firestore rules to `hearthguard-2026` (`hosted:firebase`) after tests pass.
  Functions are unchanged; no functions deploy is needed.

## Left to the builder

The exact test file placement (follow the existing rules tests for `escalationRecipients` and
`web/src/ui/alerts` tests).

## Done when

As in the item: the over-cap ack is tested in rules; sorted names are tested; `functions` tests (unit and
emulator), `npm --prefix web test`, `npm --prefix web run test:rules` and `npm --prefix web run build`
pass; the rules are deployed.

## Chain instructions

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P64` first, which closes the item and then finishes the branch.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
