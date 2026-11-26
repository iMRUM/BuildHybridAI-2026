# P76: P75 review minors (short design)

Item: `docs/queue/items/P76-p75-review-minors.md`. Size: a small change, six independent fixes.

## Why

P75's final review left six minors. None is visible in the demo, but two promises hold only by luck
(boxes "forgotten on detach", the narrow-tile rule hiding names on tiles without a toggle), and screen
readers never hear the box labels.

## Goals / non-goals

- Goals: the six points below, each with a test that failed first or a recorded reason it has none.
- Non-goals: no change to prompts, schemas, calls, event writes or the rules logic. No rules deploy.
- Anti-goal: anything that changes what the demo shows with boxes off.

## The six points (as decided)

1. **Detach race** (`web/src/inference/router/router.ts`). In both box paths (cloud-vision check and
   confirm), re-check `boxSources.has(source.id)` when the record is made, not only when the call starts.
   A call still in flight when the source detaches (or its toggle goes off) records no boxes. The event
   write in the confirm path keeps the boxes decided at call start (the alert already exists for that
   event; this point is only about the tile's latest boxes). Test: router test that detaches between the
   call's emit and its resolve, then flushes, and finds no `latestBoxes` entry for the source.
2. **Unmeasured live video** (`web/src/ui/hub/SourceTile.test.tsx`). Test: a live video tile whose
   `<video>` never reports `videoWidth`, boxes on and fresh: no `.box` element, caption starts
   "cloud ·" and ends "s ago". It pins current behaviour, so it may pass on first run; record that.
3. **Narrow-tile rule** (`web/src/ui/hub/hub.css`). Scope the under-360px container-query rules to
   `.tile-title:has(.tile-boxes-toggle)`, so audio-only tiles (no toggle) keep their source name.
   Test: `hubCss.test.ts` asserts the `.tile-name { display: none }` rule sits under that selector.
4. **Rules header comment** (`firestore.rules` ~line 80): add "with no leading zero". Comment only:
   no test, no deploy.
5. **Box labels for screen readers** (owner, 2026-11-23: name them in the visible caption).
   - Hub tile caption: `cloud · flame, person · 4 s ago`.
   - Alert caption: `Boxes from the cloud check: flame, person`.
   - Labels in box order, duplicates dropped (two people say "person" once).
   - The overlay stays `aria-hidden`; the caption is what everyone, sighted or not, reads.
   - A shared helper (`boxLabels(boxes): string`, in `web/src/ui/hub/boxes.ts`) builds the list.
   - Tests: the SourceTile and AlertDetail caption tests expect the labels; a unit test covers
     dedupe and order.
6. **Harness path decode** (`tools/harness/vite.config.ts`, `tools/harness/src/`). `/save` and `/repo`
   decode the path inside a try/catch, as `parsePngName` does: a malformed escape (`%E0`) gives 400
   (`/save`) or falls through to `next()` (`/repo`) instead of throwing.
   - Move the decode into pure helpers next to their peers: `parseRunName(url)` in `saveName.ts`;
     `repoPath(url)` in a new `repoPath.ts`, returning the relative path or null.
   - Each helper gets tests for the malformed escape.

## Approaches (point 5, the only open one)

- A. Name the labels in the visible caption: one text for everyone; a longer caption on narrow tiles. **Picked by the owner.**
- B. Screen-reader-only span: no visual change, but two audiences hear different text.
- C. Leave it: verdict text is enough; nothing changes.

## Done when

- Each point has a test that failed first, or a recorded reason (point 4 is a comment; point 2 may pin existing behaviour).
- Web, harness and rules-emulator suites are green.
- The alert page still draws boxes over the snapshot.

## Builder notes (my calls)

- Narrow tiles: the longer caption wraps (no ellipsis), so no label is cut off.
- Point 1 also covers the toggle going off mid-call: same check, same result.

## Process

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P76` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-23-p76-p75-review-minors-design.md` in place of `superpowers:writing-plans`.
