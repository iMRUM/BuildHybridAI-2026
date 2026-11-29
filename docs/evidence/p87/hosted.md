# P87 hosted check (2026-11-29)

Deploy: `firebase deploy --only hosting --project hearthguard-2026` from the P87 branch, merged with origin/master (P86 included), at about 14:12 IST. Owner approved the deploy.

Fresh guest in the owner's Chrome (Gemini Nano ready): Try the demo, then the picker (11 card videos playing, no "Clips still generating"), then Select all, Start with 14 cameras, then the hub with 14 cameras.

Events seen in the first 5 minutes (hub timeline):
- Sounds, all checked in the cloud: Chainsaw in the forest, Baby crying, Smoke alarm beeping (all at 6 s).
- On this laptop: Creek flooding (9 s), Lab bench boil-over or fire (21 s), Unattended fire in the living room (27 s, again at 153 s), Smoke or flames on the hillside (33 s), Fire or smoke (people present) in the den (39 s), Person fallen in the hallway (~4 min).
- Cross-firing from built-ins, which watch every camera, as the spec allows: Unattended fire on the hillside and lab cameras, and Fire or smoke (people present) on the lab camera.
- Quiet, as intended: Creek, calm day, and Calm waves (no events in 5 minutes).
- Not seen yet: Cat on the counter, Classroom, Dangerous waves.

**Interrupted.** At 14:14:25 IST another session deployed hosting from the root checkout (master, without P87). The live site lost P87's new files (fire-attended, smoke-alarm, the P53 clips under `/demo/p53/`, which now return the SPA's index.html), and the Beach camera failed with "no supported source" when it advanced to a new clip. The check resumes once P87 is on master and redeployed.
