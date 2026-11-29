# P19 review: where each *Done when* beat is

Video: `video/out/hearthguard-demo.mp4` (gitignored), built from take-03 with `bash video/render.sh take-03`.
2:50.1 long, 1920×1080, 30 fps, AAC audio, −13.4 LUFS integrated. Captions: `video/out/hearthguard-demo.srt`.
Contact sheet (1 fps): `docs/evidence/p19/contact-sheet.jpg`.

| Done when | Time | What is on screen |
|---|---|---|
| Opens with the friend's house fire story | 0:00 | Narration over generated b-roll (house at night, lamplit room, hob, door) |
| Unattended fire detected on-device | 0:40.0 | Living room tile: "Checking…", Nano's "possible fire, no one seen for 2 minutes" |
| …then in the cloud | 0:42.1 | "Cloud confirmed"; header counter goes to 1 double-check in the cloud |
| Phone push (main contact) | 0:42.1 | Main contact window: "Unattended fire · Living room" alert |
| Siren | 0:44.7 | Siren audio; hub shows "Stop siren" |
| Escalation to the second contact | 0:52.7 | Caption "A minute later, nobody answered"; Backup window: "New alert: Backup alert: Unattended fire" |
| Cat rule in plain English | 1:18.0–1:24.9 | Rule writer: "When the cat is on the kitchen counter, play a bark" → drafted on this laptop → saved |
| Cat barked off the counter | 1:30.9 / 1:31.5 / 1:35.8 | Match on the Kitchen tile, bark audio, the cat jumps down |
| Fall, on-device then cloud | 1:47.0 / 1:49.0 | Hallway tile, "Person fallen", cloud confirmed |
| "Are you OK?" spoken | 1:51.1 | The hub asks aloud (system voice); Backup window: "Checking in by voice…" |
| No answer → backup told at once | 1:58.1 / 1:59.1 | Caption "10-second wait shortened"; Backup: "Check-in: no answer", "Nobody answered in time, so this came to you." |
| On-device vs cloud counter | 2:18–2:40 | "How it decided" open: checks on this laptop vs double-checks in the cloud, frames that left the home |
| End card | 2:40 | "Try the demo, no login", hearthguard-2026.web.app, Firebase AI Logic, Apache-2.0 |

## Checks

- Names: no real name or email in any trace row of the shots used (141 rows; words from `video/redact.json` plus account names). Members show as "Alex" and "Sam".
- No browser chrome (pages are recorded as page content), no third-party logos; camera clips are public-domain (NIST fire) or synthetic (Veo), b-roll/music/voice generated (P51, P19).

## Known warts

- The fall clip (57 s) loops on the Hallway tile, so a person walks in again during the no-answer shot (1:58).
- The spoken "Are you OK?" uses this laptop's system voice (espeak via speech-dispatcher): what the app really does here.
- Hub text is small in the split layout (hub at 68 %); the phones carry the alert text at a readable size.
