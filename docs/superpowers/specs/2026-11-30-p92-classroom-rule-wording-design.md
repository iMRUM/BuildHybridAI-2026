# P92: Classroom demo rule wording (short design)

Approved by the owner 2026-11-30. Item: `docs/queue/items/P92-classroom-demo-camera-never-fires-items.md`.

## Intent

A judge who picks the Classroom demo card must see its rule fire. Today it never does.

## Cause (found, evidence in `docs/evidence/runs/2026-11-30-p92-*.json`)

- Clips are fine: Nano answers the hub's generic fall question yes on nearly every frame of the three classroom clips (`teacher-board-87/90/91`).
- The seeded rule text "a person collapsed on the classroom floor", asked beside the hub's fire and fall questions, matched 3 of 15 frames in each of two repeats. Nano's notes: "Not a classroom floor". The hosted Nano log (13 cameras) shows the same: q2 (fall) yes, q3 (classroom) no.
- "A person has collapsed and is lying on the floor" matched 28/30 and 29/30; "...on the floor in the classroom" 25/30.
- "Last check failed" on the tile was P101's cause (Nano ended its answers early), fixed on master.

## Approaches

1. **Reword the seeded rule (picked).** Cheapest, keeps the card on-device, directly fixes the measured miss.
2. Cloud-confirm the rule (the item's fallback). Rejected: `confirmInCloud` only verifies a Nano match, so it cannot rescue a Nano miss.
3. New clips. Rejected: the clips are not the problem.

## Design

- `web/src/demo/catalog.ts`: classroom rule `detect` becomes "A person has collapsed and is lying on the floor" (word for word the harness rule `classroom-collapsed` in `tools/harness/clips/custom-rules.json`). Name, label, severity, actions unchanged.
- `web/src/demo/seed.ts`: a household whose classroom rule still has the old text gets the full new spec, the way `P84_CREEK_DETECT` is handled.
- Test: seeding over an old-text classroom rule updates its `detect`.
- Commit the P92 harness runs, the three clips and their manifest/license/custom-rule entries.
- Done-when hosted check: after landing on master and deploying from master, a fresh guest with Classroom selected sees the rule fire within 2 minutes.

## Non-goals

No router, prompt, or card-copy changes.

## For the chain

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P92` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
