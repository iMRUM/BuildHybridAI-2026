# P103: one rule for what leads a hub camera card (design)

Item: `docs/queue/items/P103-verdict-line-leads-with-an-open-warning.md`. Short design (small change).

## Intent

The camera card's badge (`cardBadges`, P91) and verdict line (`tileVerdict`) must never disagree (P91 spec anti-goal). Today they choose the leading event by different rules:

- Badge: newest pending-and-unanswered or open (warning/critical) event, then P99's cooling hold.
- Line: open critical alarm only (P43), then the cooling hold, then the router's decision.

Mismatches: an open warning with a newer no-match (badge warns, line "Nothing to report"); a pending cloud-vision/audio event (line "⚠ rule", badge "Checking"); an old stuck pending event with a newer info cooling match (badge "Checking" forever, line the match).

## Approaches

- **A, chosen by the owner (2026-11-30):** one shared function; an open critical alarm always leads; otherwise the newest of pending, open warning, or cooling match.
- B: strictly newest first (the badge's current order plus cooling). Rejected: a newer pending check or cat warning would hide an open fire on the line, undoing P43.
- C: patch the line only to mirror the badge. Rejected: two copies of the rule drift again (that is how this bug arose).

## Design

- New `leadEvent(sourceId, events, rules, now?)` in `web/src/ui/hub/verdict.ts` (events newest first):
  1. the newest open critical alert for the source (`isOpenAlert`, severity critical) (the same event `alarmFor` gives the tile's answer buttons; it reads "Checking" while pending, and a newer warning or non-critical pending check never hides it);
  2. else the newest source event that is pending and unanswered (`status === "pending" && ack === null`), an open alert, or cooling (`coolingEvent`'s test, only when `now` is given).
  3. else `undefined`.
- `tileVerdict` uses it in place of its alarm and cooling steps; then the router decision / newest event fallback as today.
- `cardBadges` uses it in place of its `live`/`open`/`cooling` block: a pending lead gives `checking` (that rule's chip `checking`), any other lead gives `alert` with its rule's label.
- `fromEvent` shows "Checking in the cloud…" for any `status === "pending"` event (also cloud-vision/audio ones), keeping its path badge.
- `coolingEvent` itself stays unchanged (P99 decided).

Behaviour change on the badge: a non-critical pending check newer than an open critical alarm now shows the alarm, not "Checking". (Final review: a newer *critical* pending check leads, so the card names the alarm the answer buttons answer.)

## Tests (Done when)

Agreement (badge kind/label vs line text/tone) for: open warning + newer no-match; pending event, including one with no server time (`createdAt: null`) and a cloud-vision pending one; old stuck pending + newer info cooling match (the match leads both); newer pending over an open critical (the alarm leads both). Existing P43 test "an open warning does not override" flips to the new behaviour. `web/` tests pass (`cd web && npx vitest run`).

## For the chain

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P103` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-30-p103-shared-card-lead-design.md` in place of `superpowers:writing-plans`.
