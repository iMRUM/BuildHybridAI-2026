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

## Second run: P87 landed on master (ae1a63c), hosting redeployed from master (~14:29 IST)

"Restart the demo" opened the picker for a fresh guest: 11 card videos playing, no pending cards. Select all, then Start with 14 cameras. The apply took about 10 s ("Setting up the cameras…"), then the hub showed 14 cameras with Gemini Nano ready.

Events in the first 5 minutes:
- **Sounds, checked in the cloud:** Baby crying, Smoke alarm beeping, Chainsaw in the forest.
- **On the positive cards:** Creek flooding (Creek), Dangerous waves (Beach), Lab bench boil-over or fire, Smoke or flames on the hillside, Unattended fire (Living room), Fire or smoke (people present) (Den). Person fallen fired in the first run.
- **Calm cards alerted** (the spec's top anti-goal): Creek flooding on Upper creek and Dangerous waves on North beach. Built-in Unattended fire also fired on the night-time calm creek. Every one of these events says "on-device → cloud didn't answer, alert sent anyway" (fail-open).
- **Not seen in either run:** Cat on the counter, Classroom.

**Root cause, as far as I traced it: cloud vision double-checks fail on hosting for every rule, not only P87's.** The hub's decisions table shows every "Double-checked an alert" row (creek, living room, hillside, beach, lab, den, north beach, upper creek) as "Cloud couldn't decide" in 0–1 ms. Event paths in the timeline: 18 fail-open, 4 device, 3 cloud-audio. Cloud audio calls succeed, and the browser's cap is not the cause (92 of 800 calls used). A 0 ms result means the cloud call throws before any network round trip. The reason string is recorded, but the hub table does not show it (`RouterDebugScreen` does). This affects the built-in fire story's cloud confirmation too, so it is not specific to P87. It does defeat the calm cards, which rely on cloud confirmation to stay quiet.

## Third run: after the App Check fix (master with `web/src/firebase/ai.ts`; replay protection set to Monitoring)

Fresh guest, Select all, Start with 14 cameras. In about 4.5 minutes:
- **Cloud double-checks worked**, with no App Check errors:
  - Creek flooding (Creek), Dangerous waves (Beach), and Unattended fire (living room, lab, hillside): Cloud confirmed.
  - Fire or smoke (people present) in the den: Cloud confirmed.
  - Dangerous waves on North beach (calm): Cloud said no.
  - Unattended fire on the night-time calm creek: Cloud said no.
- **On this laptop:** Cat on the kitchen counter (first time seen on hosting), Lab bench boil-over or fire, Smoke or flames on the hillside.
- **Sounds, checked in the cloud:** Smoke alarm, Baby crying, Chainsaw in the forest.
- **The calm creek alerted again:** clip `gen-p53-flooding-n2-7` was cloud confirmed. The card is dropped (see the design notes), and the picker now has 13 cards.
- 177 cloud calls were used on this browser today, against a cap of 800.
