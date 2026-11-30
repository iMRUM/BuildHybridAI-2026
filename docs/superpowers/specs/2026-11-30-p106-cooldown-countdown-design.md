# P106 — Cooldown countdown under each fired rule (design)

Item: `docs/queue/items/P106-cooldown-countdown-under-each-fired-rule.md`. Size: a small change.

## Chain instructions

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P106` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Why

After a rule fires, the router's `CooldownGate` blocks new events from that rule on that camera until its cooldown ends (120 s for the demo Kitchen cat). Nothing on screen says so, so a second cat that raises no alert looks broken. A countdown on the fired rule makes that look deliberate, and shows judges the rule engine is deliberate too. The owner asked for it on 2026-11-30, through Impeccable.

## Decided (owner, 2026-11-30)

- **Where:** only on the camera card's rule chips (P91). The Rules drawer is unchanged.
- **After answer/dismiss:** the countdown keeps counting until the real cooldown ends, even after the badge and verdict go back to normal. (This replaces the brief's "the countdown comes only from `coolingEvent`": the hold ends on answer or dismiss, but the gate does not.)
- **Tick:** every 5 s, exact, on the hub's existing `useNow()` redraw. No new timer.
- **Source of truth:** the hub's events (approach A below).

## Approaches

- **A. Work it out from events (chosen).** For each rule on a camera, take its newest event. If `createdAt + rule.cooldownSec` is still ahead, the rule is cooling. Every event the gate lets through is written, cloud-rejected ones included, so this tracks the gate closely. It works in guest mode and with no router. While the P99 hold is on, it is the same event the badge and verdict use, so they agree. Known gaps, accepted:
  - `createdAt` is the server timestamp, about 1 s after the frame time the gate uses, so the countdown can end about 1 s late.
  - A page reload clears the router's in-memory gate, while the countdown still shows the old cooldown.
  - A failed event write closes the gate with no event, so no countdown shows.
  - With very long cooldowns, an event older than the hub's 50 loaded events drops out.
- **B. The router's live cooldowns (not taken).** Exact, but needs new plumbing through the router port, adapter and fake router, shows nothing without a router, and can disagree with the event-based badge.
- **C. The hold alone (`coolingEvent`) (not taken).** Disappears on answer or dismiss, which the owner ruled out.

## Design

- **Helper.** `cooldownLeft(sourceId, ruleId, events, rules, now)` in `web/src/ui/hub/verdict.ts` (or a small sibling module) returns the seconds left, or `null` when the rule never fired on this camera or its cooldown has ended. It takes the newest event for that rule on that source, whatever its status or ack. Seconds left are rounded up, so it never shows "0 s".
- **Chips.** `cardBadges` (`badges.ts`) adds `cooldownLeft: number | null` to each `Chip`. The matched chip keeps state `matched` and also gets the countdown. A rule that is cooling but no longer leads the card (answered or dismissed) gets a new chip state `cooling`. It leads the chip row after matched/checking chips, so it is never folded behind "+N more".
- **Text.** Shown inside the chip, under the label, in place of the muted "rule" caption while cooling. It is short wording built from the P105 duration words, e.g. "again in 1 min 40 s". The exact wording, look and any shortening are settled in the Impeccable shape and polish passes.
- **Screen readers.** The chip's `aria-label` gets ", cooling, about N left" (seconds rounded to the 5 s tick). There is no live region, and the countdown text is `aria-hidden`, so there are no per-tick announcements.
- **End.** When the cooldown ends, the countdown and the `cooling` state disappear on the next tick. The chip goes back to idle, or stays matched only if the hold says so.
- **Agreement:** while `coolingEvent` holds a rule, that rule's chip is matched and its countdown counts down to the same end time.

## Tests

- `cooldownLeft`: cooling (seconds left, rounded up), ended (`null`), never fired (`null`), answered/dismissed still cooling (a number), the newest of two events wins, another camera's event does not count.
- `cardBadges`: matched chip carries the countdown; after an answer, the chip is `cooling` with the countdown and the badge is Ready; after the end, the chip is idle with no countdown.
- `RuleBadges`: renders the countdown text for matched/cooling chips, none for idle; the aria-label has no per-second text.
- The `web/` test suite passes.

## Non-goals

- No Rules drawer countdown, and no router or gate changes.
- No fix for the reload reset of the gate.

## Left to the builder

- The exact wording and styling (Impeccable `shape`, then `critique` and `polish`).
- Whether the helper lives in `verdict.ts` or a new `cooldowns.ts`.

## Done when

As in the item: the countdown shows under a fired rule until its cooldown ends and agrees with the badge and verdict; tests pass; Impeccable critique and polish are done; it has been checked on the hosted demo with the Kitchen cat card (after landing on master and deploying from master).
