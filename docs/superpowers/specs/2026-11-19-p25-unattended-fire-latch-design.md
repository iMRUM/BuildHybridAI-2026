# P25: Unattended fire stays unattended (short design)

Queue item: `docs/queue/items/P25-fire-verdict-flips-to-people-present-mid.md`.

## Intent

The video's main story is unattended fire. In P13's live check, the hub confirmed "Unattended fire" for the people-free `fire-unattended.mp4`. About 22 s later it wrote "Fire or smoke (people present)" for the same clip. A judge would see the hub change its mind. Once the hub has called a fire unattended, it must not downgrade it.

## Cause (verified)

- Event `TR1KiYd36TDbIi61bRPn` (fire-attended) has on-device `personPresent: true`. Its snapshot shows the burning tree, a teddy bear on an armchair and no person.
- `presence/kitchen.lastPersonSeenAt` = 07:38:52.7Z. That one false sighting made `PresenceTracker.isUnattended` false.
- `VisualDecider` (`web/src/inference/router/decisions.ts`) resolves the fire rule per frame (`resolveFireRule`). `CooldownGate` works per rule, so `unattended-fire`'s 30 s cooldown did not hold back `fire-attended`.

## Goals / non-goals / anti-goals

- Goal: during an ongoing unattended fire in a room, further fire matches there stay under `unattended-fire`. They are held by its cooldown, as today, not turned into a people-present event.
- Goal: a fire with a person seen in the room *before* it became unattended still resolves to `fire-attended`.
- Non-goal: filtering Nano's person mistakes in general (approach B). Not persisting the latch across hub reloads.
- Anti-goal: a person walking into a burning room downgrades a critical alert. Their "Seen it" acknowledgement is the human signal.

## Approaches

- **A. Room fire latch (chosen by the owner).** Once a room's fire resolves unattended, the room stays unattended for fire until no fire match has been seen there for the unattended window (default 2 min). This fixes the flip even if Nano keeps misreading the same object.
- B. Two consecutive sightings before presence counts. Rejected: still flips if Nano repeats the mistake, and it delays real attended verdicts.
- C. A and B together. Rejected as unneeded for now.

## Design

- `VisualDecider` keeps `unattendedFireAt: Map<roomKey, lastFireMatchMs>` in memory.
- On a fire match in room R at time t:
  - latched when R has an entry and `t - entry < unattendedWindowSec * 1000`;
  - `unattended = latched || presence.isUnattended(...)`;
  - if `unattended`, set the entry to t, which refreshes the latch on every fire match;
  - otherwise delete the entry.
- The latch is set when fire *resolves* unattended, whether or not the event survives the cooldown or the cloud confirm. A cloud rejection only affects that event; later frames still go to the cloud as unattended candidates.
- Presence is still observed as today, so other rules and saved presence are unchanged.
- Tests (`decisions.test.ts`) pin the cause:
  - an unattended fire, then a fire frame with `personPresent: true` 20 s later, yields `unattended-fire` held by its cooldown, with no `fire-attended` candidate;
  - after no fire match for longer than the window, a person frame plus fire gives `fire-attended`;
  - a person seen first, then fire, still gives `fire-attended`.
- Live check: the hub on `fire-unattended.mp4` for at least 3 min after the start floor writes no `fire-attended` event. An attended frame or clip (a person with a lighter on the laptop camera) still gives "Fire or smoke (people present)".

## Left to the builder

The helper's name and shape, and whether the latch lives in the decider or a small class in `web/src/rules/`.

## Process lines

- When the chain reaches superpowers:finishing-a-development-branch, run `/pick done P25` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip superpowers:using-git-worktrees).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-19-p25-unattended-fire-latch-design.md` in place of superpowers:writing-plans.
