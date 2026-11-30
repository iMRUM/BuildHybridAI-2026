# P19 — Demo video

Status lives in the index (`../README.md`), not here.

## Why

Judges may score from the video alone, and only the first 3 minutes count.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §1 (stories, judging)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §2 item 3
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 (video rules, content rules)

## Decided

- It opens with the friend's-house fire story; the cat scene is second.
- It is in English, or has English subtitles.

## Open question

What are the script, the shot list, and the recording plan (screen capture plus phone footage)?

## Done when

- A public YouTube video, 3:00 or shorter, in English.
- It shows the unattended-fire detection on-device and then in the cloud, the phone push, escalation to the second contact, the cat barked off the counter, and the on-device vs cloud counter.
- No third-party logos or unlicensed media appear.
- It shows the fall voice check-in: the spoken "Are you OK?", no answer, then escalation to the second contact.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
- 2026-11-21 amendment (spec §10.1): now depends on P34. The video must also show the fall voice check-in ("Are you OK?" with no answer, then escalation). Show P35-P37 features briefly if they have landed.
- 2026-11-21: amended by `/superbrainstorming`: added dep P43 (design audit and polish pass) so the video is filmed on the final redesigned UI (P39-P43).
- 2026-11-22 (P51): generated media for the edit is in `assets/generated/`: 12 silent b-roll shots (Veo 3.1 fast, 8 s, 720p: lamp-lit empty living room, a pan left on a lit hob, the front door closing, hallway and stairs at dusk, a house at night with one window lit, a phone buzzing on a café table) and 6 instrumental music beds (Lyria 2, about 33 s each: calm, tension, resolve × 2). All are synthetic and listed in `assets/generated/LICENSES.md`; prompts and seeds are in `assets/generated/prompts.json`. B-roll supports the story; it never replaces the real friend's-house opening or the real cat footage. Generator: `tools/mediagen/` (quota only until 2026-11-23 23:59 PT).
- 2026-11-28: amended by `/add`: added dep P78 (owner's screen-by-screen UX/UI review) so the video is filmed on the final look.
- 2026-11-28: amended by `/add`: added dep P83 (hub as a conversation, owner's chosen redesign) so the video is filmed on the final hub.
- 2026-11-29: amended: removed dep P83 (owner parked P83); the video films the current hub unless P83 lands first.
- 2026-11-30: Design waiting for owner review: docs/superpowers/specs/2026-11-29-p19-demo-video-design.md
