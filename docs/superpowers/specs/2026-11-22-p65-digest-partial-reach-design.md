# P65 — Digest says which backups were reached (short design)

Date: 2026-11-22. Item: `docs/queue/items/P65-digest-says-which-backups-were-reached.md`.

## Intent

P60 records each backup contact's outcome (`EventDoc.escalationRecipients`, uid → `sent | no-devices | failed`).
The away digest and Ask-your-home still read only the household-wide result, so an escalation that reached 1 of 2
backup contacts reads "escalated to backup contacts" and is tallied as escalated. That is false comfort. Fix the text
path so partial reach never reads as full escalation.

## Goals / non-goals / anti-goals

- Goal: a partial-reach event says "reached N of M backup contacts" in its line, and is tallied apart from full escalation.
- Non-goal: naming people. Owner's choice (2026-11-22): count only; no display names enter the Nano or cloud prompt.
- Non-goal: prompt changes. P56 prints status words and header counts verbatim (`pick.ts`).
- Anti-goal: changing wording for events without `escalationRecipients` (before P60) or for full / zero reach.

## Approaches

- **A. Count only (picked by the owner).** Derive the outcome from the recipients map inside `compact.ts`. No new
  inputs, no names in prompts, few extra tokens.
- B. Name them. Clearer, but needs display names threaded from the hub through the text path, and sends names to the
  cloud model. Rejected for privacy and scope.

## Design

`web/src/inference/text/compact.ts`:

- `escalationOutcome(e)` gains a `"partial"` result. When `escalationRecipients` is a non-empty map:
  all `sent` → `"escalated"`; none `sent` → `"unreached"`; some `sent` → `"partial"`. Without a map (or an empty
  one), today's P59 logic is unchanged. It returns the counts for partial (e.g. `{ kind, reached, total }`, or a
  helper `recipientCounts(e)`); the exact shape is the builder's call.
- `eventStatusWords(e)`: partial → `"reached N of M backup contacts"`.
- Header: `LogHeader` gains `partial: number` (real events only). `escalated` counts full escalations only. The
  model-text tally line becomes
  `Escalated to backup contacts: E.[ Partly reached backup contacts: P.][ Couldn't reach backup contacts: U.] Not acknowledged: A.`
  (the optional parts only when > 0).
- `pick.ts` `renderDigest` first sentence: after the P59 unreached clause, add a partial clause when > 0, e.g.
  "; 1 alert reached only some of your backup contacts." (my call: partial is the next most serious thing after
  reaching nobody, and P59 set the precedent of naming it up front). Joined naturally when both are present; exact
  joining is the builder's call.
- `fixtures.ts` `EventSpec` takes an optional `escalationRecipients` so tests can build these events.

## Tests

- Partial-reach event: line says "reached 1 of 2 backup contacts", never "escalated to backup contacts"; header
  `escalated` excludes it, `partial` counts it; digest first sentence names it.
- Full reach via map → "escalated to backup contacts"; zero reach via map → "couldn't reach backup contacts".
- Event without a map (pre-P60) → unchanged wording.
- Done when: `npm --prefix web test`, `npm --prefix web run build`, `npm --prefix web run test:texteval` pass.

## For the chain

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P65` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
