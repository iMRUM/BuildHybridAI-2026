# P59: Digest says when escalation reached nobody (short design)

Queue item: `docs/queue/items/P59-digest-says-when-escalation-reached-nobody.md`. Size: a small change.

## Intent

P52 stores `escalationResult` (`sent` | `no-devices` | `failed`) on events. The away digest and Ask-your-home (`web/src/inference/text/compact.ts`) still look only at `escalatedAt`. They say "escalated to backup contacts" and count an escalation that reached nobody as escalated, so the owner can be told help was sent when it wasn't.

## Goals

- A `no-devices` or `failed` event reads "couldn't reach backup contacts", never "escalated to backup contacts", and it is not counted as escalated.
- The digest's first sentence names the unreached ones (owner, 2026-11-22): "...; 2 not acknowledged; 1 alert couldn't reach your backup contacts." The clause appears only when the count is above zero.
- The text the model reads gets a separate count: "Escalated to backup contacts: N. Couldn't reach backup contacts: M. Not acknowledged: K." The middle sentence appears only when M > 0.

## Non-goals and anti-goals

- No changes to prompts, the backend, or the alert detail screen (P52 covers that screen).
- Results for each backup contact are out of scope (P60).
- Anti-goal: an event from before P52 (with `escalatedAt` and no `escalationResult`) changes its wording. It keeps "escalated to backup contacts" and still counts as escalated.

## Approach

One helper, `escalationOutcome(e): "escalated" | "unreached" | null`, in `compact.ts`:

- `"unreached"` when `escalationResult` is `no-devices` or `failed`. This holds even when `escalatedAt` is null, because `abandonEscalation` writes `failed` without setting `escalatedAt`.
- `"escalated"` when `escalationResult` is `sent`, or when it is absent and `escalatedAt` is set.
- `null` otherwise.

`eventStatusWords`, the header counts (`LogHeader.escalated` and a new `LogHeader.unreached`), and `renderDigest` in `pick.ts` all use this helper. As with `escalated`, the counts include real events only, not false alarms. Events with different outcomes already fall into separate groups, because the grouping key includes the status words.

Other approaches considered: fixing only the per-event wording (the owner chose counts too); moving the logic into the prompt (goes against P56: the code writes the facts).

## Tests

- `compact.test.ts`: status words and both counts for `sent`, `no-devices`, `failed` without `escalatedAt`, and an event from before P52.
- `pick.test.ts`: the digest's first sentence with and without unreached events.
- `fixtures.ts`: `eventFromSpec` accepts an optional `escalationResult`.
- Verify: `cd web && npm test`, `npm run build`, and `npm --prefix web run test:texteval` (offline) all pass.

## Session notes

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P59` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-22-p59-digest-escalation-reached-nobody-design.md` in place of `superpowers:writing-plans`.
