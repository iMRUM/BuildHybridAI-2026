# P25 — Fire verdict flips to "people present" mid-clip

Status lives in the index (`../README.md`), not here.

## Why

The video's main story is unattended fire. In P13's live check (2026-11-19), the hub confirmed "Unattended fire" for the people-free `assets/demo/fire-unattended.mp4`. About 22 s later it wrote "Fire or smoke (people present)" for the same clip. A judge watching the timeline would see the hub change its mind, and the second event's alert text says people are present.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.2 (unattended = nobody seen in that room for 2 minutes)
- `docs/queue/knowledge-log.md`, entries "P05 rules and events model" (presence, start floor), "P23 tile shows the decided rule" and "P13 escalation and second contact done"
- `web/src/rules/` (PresenceTracker, unattended logic), `web/src/inference/router/` (FIRE_DETECT resolution, cooldowns)
- Firestore, household `l3noJHz8gtTHVBsHzmLwwOca7ih2`: event `6SPRDoftm1W6LCQlBHgh` (unattended, 07:38:33Z) followed by `TR1KiYd36TDbIi61bRPn` (fire-attended, 07:38:55Z)

## Decided

- Nothing yet.

## Open question

Why does the second fire event resolve as "people present"? Possible causes:
- a Nano `personPresent: true` on one frame updating presence;
- the unattended-fire cooldown handing over to the fire-attended rule;
- presence state written by the first event.

What should happen while a fire event is still open in a room?

## Done when

- Running the hub on `fire-unattended.mp4` for at least 3 minutes after the start floor writes no "people present" fire event. A test pins the cause.
- An attended-fire clip (when P04 lands), or a frame with a person, still yields "Fire or smoke (people present)".

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

### 2026-11-19: done

- **Cause (verified):** one on-device Nano answer with `personPresent: true` on a people-free fire frame. The snapshot shows the burning tree and a teddy bear, no person. It set `presence/kitchen.lastPersonSeenAt`. `VisualDecider` resolves the fire rule per frame, and `CooldownGate` works per rule, so `fire-attended` fired while `unattended-fire` was cooling down.
- **Fix:** a per-room in-memory fire latch in `VisualDecider` (`web/src/inference/router/decisions.ts`).
  - Once a room's fire resolves to `unattended-fire`, later fire matches there stay unattended until no unattended fire match has been seen in that room for `unattendedWindowSec` (default 120 s). They are held by the unattended rule's cooldown.
  - The latch is set only when the unattended rule actually resolved, so a disabled rule never suppresses `fire-attended`.
  - Presence observation is unchanged.
- **Tests:** a new `describe("unattended fire latch (P25)")` with 7 tests in `decisions.test.ts`. The first, "a false person sighting during an unattended fire does not flip it (P25 cause)", pins the cause. It failed before the fix and passes after. Full suite: `npm --prefix web test` → 63 files, 597 tests passed. `npx tsc --noEmit` clean.
- **Live check (hosting deployed from this branch at 3b14d56 to hearthguard-2026):**
  - `fire-unattended.mp4` ran on the Kitchen cam from 12:39:55Z to 12:46:50Z (~7 min after the 2-min start floor). Events: `fzc5mCLnO6bRNkKVBLC7` and `Oh1RmjtSfYAg6E4Cm8e1`, both `unattended-fire` (the second after the 300 s cooldown). No `fire-attended`.
  - Nano made false person sightings during the run (`lastPersonSeenAt` 12:45:12Z, then 12:46:37Z). Both events were acknowledged ("seen") within 40 s, so nothing escalated.
  - Attended: the owner held a lit lighter on a "Laptop cam" (Kitchen) → `ZpBqF8zhOj5SdmfMsFOM` `fire-attended`, `personPresent: true`, cloud confirmed. The test source was removed afterwards.
- **Final review:** a fresh reviewer (opus) found no critical or important issues: "Ready to merge: Yes". Deferred minors are in the knowledge log.
- **Spec:** `docs/superpowers/specs/2026-11-19-p25-unattended-fire-latch-design.md`. **Plan:** `docs/superpowers/plans/2026-11-19-p25-unattended-fire-latch.md`.
- **Session:** resume with `claude --resume dd718dbb-b3b1-481e-9f44-1cc0b766562b`.
