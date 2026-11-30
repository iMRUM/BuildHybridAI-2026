# P99: the verdict line keeps a match while its rule cools (short design)

Item: `docs/queue/items/P99-verdict-line-keeps-a-match-while-its-r.md`. Size: a small change.

- You are already in this item's isolated worktree (`.worktrees/P99`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P99` first.

## Why

P91's live check showed the Kitchen card with the cat on the counter. Its badge said "Cat on counter" and the verdict line under it said "✓ Nothing to report". The P91 spec says the two never disagree.

## What the code really does (premise correction)

The item says the router does not ask about a cooling rule. That holds for audio (P57) but not for camera frames: every Nano or cloud-vision frame check asks every visual rule (`router.ts` `check` → `buildQuestions`). The cooldown only stops a new event from being written (`decisions.ts` `consider`). So the live "Nothing to report" was Nano answering "no" while the cat was still there (a miss). The badge's hold in `cardBadges` keeps the event for the whole cooldown regardless of later answers.

## Decision (owner, 2026-11-30)

Both the badge and the verdict line hold a matched rule's event through its cooldown (120 s in the demo, 300/900 s for built-ins), unless the alert is answered (`ack` set) or dismissed. A later "no" from a frame check does not clear it during the cooldown. *Reason: the event is real and recent; a Nano miss should not make the card claim nothing is there; the demo card stays stable.*

This amends *Done when*: "a later check that did ask about the rule can still clear it" becomes "answering or dismissing the alert clears it, and so does the end of the cooldown".

## Approaches

- **Hold through cooldown (chosen):** one event-based hold shared by badge and verdict line.
- Follow the newest check: drop the badge hold. Rejected: the cat card flips on every Nano miss.
- Hold, cleared by N consecutive "no" answers: rejected for now. It needs per-rule answers threaded into the hub, which is more logic for little demo gain.

## Design

- `verdict.ts` gains an exported `coolingEvent(sourceId, events, byId, now)`. It returns the newest event for the source whose rule is still cooling (`now < createdAt + cooldownSec*1000`), with `ack === null` and status not `dismissed`. This is the logic moved verbatim from `cardBadges`.
- `tileVerdict` takes `now`. After the open-critical check, a cooling event wins and is rendered by `fromEvent` ("⚠ <rule name>", its time, its path badge, "Checking in the cloud…" while pending). Otherwise it does what it does today.
- `cardBadges` uses `coolingEvent` in place of its own block, so there is one rule for both.
- `HubScreen` passes `now` to `tileVerdict`. `now` already ticks for the badges, so the hold ends on its own.
- Audio's P57 `leftOutCooling` path and `verdictDecision` stay as they are.

## Tests

- `verdict.test.ts`:
  - A vision match event is cooling, and a newer frame-check `no-match` asked about the rule: the line keeps "⚠ Cat…".
  - The same case after the cooldown ends: "✓ Nothing to report".
  - An acked or dismissed event during the cooldown: no hold.
  - The same setup run through `cardBadges` gives a matching badge.
- The existing `badges.test.ts` cooling tests still pass.

## Done when

- The `web/` tests and typecheck pass.
- On the hosted demo, the Kitchen cat card keeps "Cat on the kitchen counter" through its cooldown, with the badge in agreement. A hosting deploy goes from master only, after the merge (memory: deploy hosting from master only).
