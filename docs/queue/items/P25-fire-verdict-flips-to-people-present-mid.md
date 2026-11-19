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
