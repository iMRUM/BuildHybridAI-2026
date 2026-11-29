# P79: Fall is not starved by a busy fire camera (design)

Queue item: `docs/queue/items/P79-fall-is-not-starved-by-a-busy-fire-came.md`. Short design (small change).

## Intent

On the hosted demo (no Nano, cloud vision on), unattended fire, the cat and baby crying fire within a minute. Person fallen takes about 5 min. A judge, or the demo video, waits too long. The fall must fire within 90 s of the consent click while the fire camera keeps matching. The same starvation must not happen on a real Nano hub with several cameras.

## Why it happens today (found in the code)

- Cloud-vision checks share the router's single Nano slot (`router.ts` `pump()` / `busy`). The demo's default home selection has 4 video cameras. Two fires and the cat move all the time, so the slot is nearly always busy.
- `queue.ts` ranks motion before heartbeat, and puts cameras with a match in the last 2 min first. The fire camera matches on every check, even when its rule only hits the 120 s cooldown. The still hallway camera sends only heartbeats, and a frame that waits 12 s is dropped.
- Person fallen needs unbroken matches over 30 s (`StillnessTracker`; reset on a no-match or on a 60 s gap). `fall-hold.mp4` loops every 57 s with about 45 s of the person down. Heartbeats come every 20 s (active) or 30 s (quiet). If one check is late or dropped, the run reaches the next loop's standing frames and resets.

## Goals

- Demo (no Nano, cloud vision): person fallen fires within 90 s of consent while the fire camera matches.
- Any hub: a camera whose matches only hit an open event's cooldown does not delay another camera's checks beyond that camera's normal spacing.
- Cloud cost unchanged: per-camera 10 s spacing, the daily frame and call caps, and the kill switch all stay as they are.

## Non-goals

- No change to rule logic: stillForSec 30, STILL_GAP_MS, cooldowns, fire latch.
- No change to the demo clips or catalogue.
- No UI change.

## Approaches (owner picked A, 2026-11-29)

- **A, all three parts below (picked).** Fixes both the demo and Nano homes; the most code, but each part is small and tested on its own.
- B: cloud lane and timed still check only. Meets the demo target, but a Nano hub can still starve the fall.
- C: fair queue only. Smallest, but four demo cameras still share one slot, so the 90 s target is not reliable.

## Design

1. **Fair queue (`queue.ts`, both modes).**
   - "Recent match" priority counts only a match that was not held just by cooldown. The router calls `markMatch` only when the check produced a candidate, or matched a rule that was not cooldown-held. A camera whose every match is held by cooldown gets no priority. `pipeline.boost()` stays as it is (heartbeat rate only).
   - Among frames of equal rank, the camera served longest ago goes first, replacing first-queued `seq`. The queue remembers when it last handed out each source.
   - Aging (PROMOTE_MS), stale drop (STALE_MS) and motion-before-heartbeat stay.
2. **Own lane for cloud vision (`router.ts`).** In cloud-vision mode a check does not take the Nano slot. At most one check per camera is in flight, and at most `VISION_CONCURRENCY = 4` at once. `queue.next()` takes a filter so it skips sources with a check in flight. Nano checks keep the single slot. A mode change still clears the queue. A vision check that comes back after its mode changed is dropped as today.
3. **Timed still check (`router.ts`, `stillness.ts`).** When a source's still run is open after a decision, the router sets one timer for that source at run start + stillForSec. On the timer it calls `pipeline.forceHeartbeat()`, so a check lands when the 30 s are up instead of at the next heartbeat. In vision mode the timer is also no earlier than the camera's last vision frame + 10 s, so spacing never refuses it. The timer is replaced on each new decision, cleared when the run resets, and cleared on detach and stop. `StillnessTracker` gains a read-only `runStart(sourceId)`.

## Tests (Done when, part 2)

- `queue.test.ts`: a cooldown-only camera does not outrank a heartbeat camera; least-recently-served order for equal rank.
- `router.test.ts`, Nano and cloud-vision modes: a busy fire camera (motion candidates every second, matching, rule in cooldown) next to a hallway camera on heartbeats. Each hallway frame is checked within one check duration of arriving: none dropped, none past its spacing.
- `router.test.ts`: an open still run gets a forced check at run start + 30 s, and person fallen fires then. No forced check after the run resets or after detach.
- The full web test suite passes.

## Verify (Done when, part 1)

Deploy Hosting from this branch's build (`hosted:firebase`). Run the fresh-profile hosted check: Playwright Chromium without Nano, storage cleared, Try the demo, consent click. Record how many seconds after consent each rule fires. Person fallen must be at or under 90 s, with the fire camera matching. Screenshots go in `docs/evidence/p79/`.

## Left to the builder

Exact queue key order, timer bookkeeping, and how the router test fakes check latency.

## Session lines

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P79` first, which closes the item and then finishes the branch.
