# P131 — Record all demo takes on the submission build

Status lives in the index (`../README.md`), not here.

## Why

The current master (after P129: new app icon and mark) is the build that is submitted. Every showcase take must show it, so earlier footage is not reused unless it already shows this build.

## Sources

- Spec `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §12 (the three showcases)
- P115's item, design and output (duck clip check, `rubber_duck_demo.mp4`, emulator camera feed); P116 and P117 (dropped, their *Decided* still applies)
- P19's parked branch `P19-demo-video-items-p19-demo-video-md`: `video/capture/`, recorder, capture profiles, preflight

## Decided

- Three takes, in the edit order: 1. "Use your spare phone": the emulator phone joins the hub as a camera, fed `rubber_duck_demo.mp4`, and the rubber-duck rule fires. 2. The cat on the counter, the bark heard on the device that saw it. 3. Dangerous waves alert while calm waves stay quiet under the same rule.
- Recorded on the live hosted build at 1080p with app audio. No real names or emails on screen.
- Reuse P115's output where it shows the submission build; re-record otherwise.
- Raw takes in `video/takes/P131/` (gitignored), each with a timed shot list (key moments) in `video/transcripts/P131.md`.
- Deadline: 2026-11-30 14:00 PT (22:00 UTC).

## Open question

Which parts of P115's take can be kept as is?

## Done when

- One clean take of each of the three showcases, on the submission build, readable at 1080p.
- `video/transcripts/P131.md` lists the timestamps of each key moment (phone joins, rule saved, rule fires, bark, waves alert, calm stays quiet).

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
- 2026-11-30: added by `/add` (owner: this is the submission version; re-record all takes). Supersedes P116 and P117 (dropped). Depends on P115, which the owner kept because it is almost done and its output may be reused.
