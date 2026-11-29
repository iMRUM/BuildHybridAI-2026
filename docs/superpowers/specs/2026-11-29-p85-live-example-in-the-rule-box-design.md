# P85 — Live example in the rule box (short design)

Item: `docs/queue/items/P85-live-example-in-the-rule-box.md`. Small change.

## Intent

The new-rule box "What should Hearthguard watch for?" always shows "Tell me if the dog gets on the sofa…". The owner wants its example to show what one of the cameras sees right now, refreshed about every 6 s, so it is clear the hub is watching *your* home, and so it makes a good shot for the demo video (P19).

## Goals, non-goals, anti-goals

- **Goal:** while the new-rule box is open and empty, its placeholder is a short on-device description of a live camera's scene, refreshed about every 6 s.
- **Non-goal:** turning the scene into a suggested rule, a "use this" button, or examples in the edit form or the folded `rule-detect` field.
- **Anti-goals:** any frame leaving the home for this; safety checks waiting behind it for more than one call; a flicker of errors or empty text in the box.

## Decided (owner, 2026-11-29)

- **Wording: a scene description**, for example "A mug on the kitchen counter." Not phrased as a rule.
- **Approach: a spare-time job in the router** (approach A below).
- From the item: on-device Nano only; fixed example when Nano is unavailable; refresh only while the box is open and empty, and stop when the user types.

## Approaches

- **A. Router spare-time job (chosen).** The router runs the scene call only when its check queue is empty and no check is running, so safety checks always come first. A safety frame that arrives during the job waits at most one call (about 3-5 s, inside the 12 s stale limit).
- **B. Scene field on the safety prompt.** No extra calls, but it changes the safety prompt that the P36 accuracy numbers measured, lengthens every check, and refreshes at the check rate (20-30 s when quiet), not every 6 s.
- **C. Direct Nano call from the box** (like "Test on a camera"). No router change, but it can't see the router's queue, so it can collide with safety checks.

## Design

- **Router** (`web/src/inference/router/`): `describeScene(): Promise<{ sourceId: string; sourceName: string; scene: string } | null>`.
  - Returns `null` at once unless the mode is `running` (Nano on-device). Never runs in `cloud-vision` or `paused` mode, so cloud vision is never used.
  - Runs only through the router's own one-at-a-time slot: it starts only when `busy` is false and the queue is empty. If a check is running or queued, it waits for the next free moment, or gives up after a short wait and returns `null`; the next 6 s tick tries again.
  - While the scene call runs, `pump()` does not start a check. When the call ends, `pump()` runs, so a waiting safety frame goes next.
  - It rotates through the attached cameras (round robin) and takes a fresh frame from that camera. It uses its own short prompt and schema `{ "scene": string }` ("Describe what this home camera sees in at most 10 words."). It records no decision, writes nothing, and uploads nothing. Its timeout is shorter than the safety checks' 30 s.
  - The scene is trimmed and capped (about 80 characters). An empty or unparseable reply returns `null`.
- **Rule box** (`web/src/ui/hub/rules/CustomEditor.tsx`): a new optional prop `liveExample?: () => Promise<string | null>`. A small hook calls it every 6 s while `describe` is empty and the box is mounted, never two at a time, and stops on unmount and while text is in the box. The placeholder shows the latest non-null scene; until the first one arrives, or when every call returns `null`, it shows the current fixed example. A value that arrives after the user starts typing is ignored.
- **Wiring:** `RulesDrawer` → `HubScreen` passes `() => router.describeScene().then(r => r?.scene ?? null)` for new rules. The fake router returns canned scenes. Demo and signed-in hubs both use the real router, so the demo works too.

## Left to the builder

- How the fresh frame is taken (a one-off sampler like `grabFrame`, or the pipeline's newest frame if it is recent enough).
- The exact wait-or-give-up timing, the scene timeout, and whether the placeholder names the camera ("Kitchen cam: a mug on the counter"). Keep it short.
- Tests: router (no scene call while a check is busy or queued; a safety frame goes next after a scene call; `null` in cloud-vision or paused mode), and editor (refresh timing, stop on typing, fixed fallback).

## Done when (from the item)

- In the demo and in a signed-in household with a live camera, the example changes about every 6 s to match what the camera shows.
- It falls back to the fixed example when Nano is unavailable, and it never sends anything to the cloud.
- `web/` tests pass, and it has been checked in Chrome on the hosted demo.

## Working notes

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P85` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-29-p85-live-example-in-the-rule-box-design.md` in place of `superpowers:writing-plans`.
