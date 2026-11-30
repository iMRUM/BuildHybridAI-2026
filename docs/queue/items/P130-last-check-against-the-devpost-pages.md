# P130 — Last check against the Devpost pages

Status lives in the index (`../README.md`), not here.

## Why

The deadline is 2026-11-30 14:00 PT. The last two Devpost updates, the overview page and the official rules may require things the queue doesn't track yet. A missed requirement could disqualify the entry, which would be worse than any rough edge in the app.

## Sources

- https://firebasehybridaihackathon.devpost.com/updates/47985-your-weekend-game-plan-3-days-until-the-deadline
- https://firebasehybridaihackathon.devpost.com/updates/47953-last-build-week-your-schedule-and-what-slows-builds-down
- https://firebasehybridaihackathon.devpost.com/
- https://firebasehybridaihackathon.devpost.com/rules
- Read the pages in Chrome (Claude in Chrome is connected).
- `items/P20-devpost-submission.md`, spec §3 (rules summary), `README.md`

## Decided

- This item only checks. It reads each page and records every requirement in `docs/evidence/devpost-last-check.md`, marked met, not met, or owner-only, with evidence for each (live hosted URL, repo, video, App Check, Firebase AI Logic at runtime, English, no secrets, license, Try the demo without login).
- It fixes only small, safe gaps. Anything bigger becomes a note for P19 or P20.
- Deferred by the owner (2026-11-30): they start it when they judge everything else ready.

## Open question

Which form fields and requirements the pages state that P20 doesn't already cover.

## Done when

- Every requirement from all four pages is listed with a status and evidence in `docs/evidence/devpost-last-check.md`.
- The owner gets a short list of what is still open before 14:00 PT.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
- 2026-11-30: added via `/add`; deferred by the owner until they judge everything else ready.
- 2026-11-30: done (owner started it at 12:50 PT; claim forced past the deferral). Read all four pages in Chrome; 24 requirements in `docs/evidence/devpost-last-check.md`. One NOT MET: repo private. Owner chose "public as-is" (personal Gmail stays in commit history). Fixed the README licence (said Apache-2.0; LICENSE is GPL-3.0 since c94a531). Live URL 200. Owner-only: platform, description, video public ≤3 min English, Submit. No spec/plan: check-only item with a fixed design, done under deadline.
