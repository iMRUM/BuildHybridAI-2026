# P75 — P72/P74 review minors (short design)

Approved by the owner 2026-11-23. Item: `docs/queue/items/P75-p72-review-minors.md`.

## Intent

Clear the ten minors left by the P72 and P74 final reviews in one branch. Two are visible in the demo (boxes misplaced before the video is measured; "none yet" after a box decision leaves the 200-entry log); the rest harden code and tests.

## Goals / non-goals

- Goal: each point has a test that failed first, or a recorded reason it could not (test-only points whose behaviour is already right; pinned snapshots, proven by a one-off mutation).
- Non-goal: any change to prompts, schemas, call counts or event writes when boxes are off.
- Anti-goal: breaking the alert page's boxes over the uncropped snapshot, or pushing event writes over Firestore's 1000-expression limit.

## Approaches

Each point has one sensible way. The only real choice was point 2: keep latest boxes in the router (chosen: it owns decisions and survives hub re-renders) versus a memo in `HubScreen` (lost on remount, duplicates router state).

## Design

1. `BoxOverlay` gets `fit: "cover" | "whole"`. `cover` (video tiles) draws nothing until measured; `whole` (alert image, `video` null) keeps percentage placement.
2. `RouterStats` keeps the newest `{boxes, at}` per source outside the log; the snapshot carries it (`latestBoxes`), `HubRouterSnapshot` passes it through, and the tile helper reads it.
3. Fixtures generated from the code at `1aed17f^` (pre-P72): `visualSchema()`, `buildDevicePrompt(qs)`, `deviceCloudSchema()`, `DEVICE_JSON_SCHEMA` (and the cloud visual prompt if it has a boxes switch). Off-path output must equal them.
4. `/save-p72` handler moves to `tools/harness/src/`; malformed path decode → 400; body over 5 MB → 413. Unit-tested.
5. Toggle moves into the tile header. Screenshot at the narrowest tile width; the owner picks header vs actions row (the item's open question).
6. Person-box colour becomes a `--box-person` token.
7. Router tests: two rules matching one cloud-vision frame; a dismissed confirm with boxes. Each event keeps only its own rule's boxes plus every person box.
8. Overlay is `aria-hidden`; the visible caption stays.
9. `AlertDetail` renders the snapshot `<img>` once, wrapped only when boxes exist (test: the same img node survives boxes arriving).
10. Coordinates use `(1000|0|[1-9][0-9]{0,2})` in `decodeBoxes` and in `isValidBoxes` (still one regex). New rules test for `0100`; the "widest boxes" canary stays green; deploy rules to `hearthguard-2026` (approved).

## Left to the builder

Fixture file layout, token location, test names, exact body-limit mechanics.

## Chain instructions

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P75` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
