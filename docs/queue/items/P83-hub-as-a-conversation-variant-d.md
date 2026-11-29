# P83 — Hub as a conversation (variant D)

Status lives in the index (`../README.md`), not here.

## Why

The owner judged the current hub generic and rejected it, and two rounds of alternative directions (four skins on one dashboard, then four structural ideas). On 2026-11-28 the owner chose variant D, "The house tells you", over the others. The hub sets the theme for the whole product, and the demo video (P19) films it.

## Sources

- `docs/design/hub-variants/r2-d-talk.html` (the chosen mockup; open from disk, served fonts in `docs/design/hub-variants/fonts/`)
- `docs/design/hub-variants/` round 1 and the other round 2 mockups (rejected or not chosen, a record only)
- `docs/design/brief.md` (the Reading lamp brief this supersedes for the hub)
- `.impeccable/critique/2026-11-28T13-09-29Z__web-src-ui-hub-hubscreen-tsx.md`
- `web/src/ui/hub/HubScreen.tsx`, `StatusStrip.tsx`, `SourceTile.tsx`, `EventTimeline.tsx`, `HybridPanel.tsx`, `web/src/ui/hub/digest/`

## Decided

- Owner chose D on 2026-11-28. The hub becomes a conversation feed: the house reports events in plain sentences with the frame attached; the alarm is one red message with Seen it, False alarm and Stop siren as replies; a "Tonight so far" message carries the path of light; an Ask-your-home box sits at the bottom.
- Rooms are a left rail with live thumbnails and an alarm badge. A right column holds While you were out, speed and who is told next.
- Look: light and friendly, Schibsted Grotesk with Atkinson Hyperlegible Next, lilac-grey and white, one red alarm message. Teal still means on this laptop, blue cloud, red only danger.
- `docs/design/brief.md` is amended: the hub is no longer always dark; Reading lamp is superseded for the hub.
- Out of scope: carrying the theme to sign-in, alerts, household and node screens (a later item).
- P19 depends on this item so the video shows the final hub.

## Open question

How do the live camera tiles, the add-camera panel, the rules drawer and the notices (siren, no phone, cloud stop, no Nano) fit a feed layout without losing function, and what does the feed show when the hub is empty or the router is not connected?

## Done when

- The hub renders as the chosen mockup with real data (events, live frames, decisions, digest, Ask your home), in demo and signed-in households.
- Seen it, False alarm and Stop siren work from the alarm message; a critical message stays red until answered.
- Every existing hub function still works (add camera, rules, sound, notices); `web/` tests and `scripts/contrast-check.mjs` pass with the new pairs; `docs/design/brief.md` is amended.
- Checked in Chrome on the hosted demo, 1280 and 1440 wide.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-28: added by `/add`, owner approved the draft, with P19 depending on it. Deadline note: submission closes 2026-11-30 14:00 PT.
- 2026-11-29: deferred by the owner: parked, to return only if time remains before the deadline. Claim released; worktree `.worktrees/P83` and branch kept (13 commits, unmerged). P19 no longer depends on it.
