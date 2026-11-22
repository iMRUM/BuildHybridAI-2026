# P36 — Away digest and Ask-your-home (PREFER_ON_DEVICE)

Status lives in the index (`../README.md`), not here.

## Why

The app uses only `ONLY_ON_DEVICE` and `ONLY_IN_CLOUD`, so a judge never sees the SDK's own hybrid mode. A text-only digest and Q&A over the event log can use `PREFER_ON_DEVICE` safely: it is private on Nano and still works without it. This answers the Technological Implementation question directly.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §10.3 (text assistants)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.3 (why frames never use PREFER_ON_DEVICE)
- `web/src/inference/router/deviceModel.ts`
- Firebase AI Logic hybrid docs (on-device token limit, unsupported features)

## Decided

- Text only: event records, never frames.
- `PREFER_ON_DEVICE`, and the UI labels whether the answer came from the device or the cloud.

## Open question

What is in the digest (a time window, per room, false alarms avoided)? How is a long log trimmed under the on-device token limit? Where does it show: the hub, the alerts view, or both?

## Done when

- The hub shows a "While you were away" digest and an Ask box. On the laptop with Nano, the answer is labelled on-device; in a Chrome profile without Nano, it is labelled cloud and still works.
- Questions about the seeded demo household get correct answers.
- Tests cover log trimming and the device/cloud label. Decisions are counted in the hybrid counter.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` after a review of the Devpost site (spec §10).
- 2026-11-21: done. Spec `docs/superpowers/specs/2026-11-21-p36-away-digest-and-ask-design.md`, plan `docs/superpowers/plans/2026-11-21-p36-away-digest-and-ask.md` (turbo, native execution). Session `b16a9285-a954-4719-b2f9-7ce311dff189`.
  - **What changed:** `web/src/inference/text` (log compaction with exact tallies and named false alarms under a 6k-token budget, digest/ask prompts, `PREFER_ON_DEVICE` text assistant labelled from the SDK's `inferenceSource`, answer tally, demo-shaped fixture log). `web/src/ui/hub/digest` (window since hub last seen, capped at 24 h; `DigestCard` with Refresh, Ask box, labels, error + Retry, privacy note). Hub wiring, hybrid-strip text tally, `listEventsSince` in `eventsRepo`, `nanoForcedOff` exported from `deviceModel`. Emulator seed: `node --experimental-strip-types web/scripts/seed-digest.mts --hid <uid>`.
  - **Live (lab Chrome profile, emulators, seeded demo log):** on Nano the digest was correct and labelled "On-device · Gemini Nano" (5.1 s); "Did anything happen in the kitchen today?", "Was there a fall?", "How many false alarms were avoided?" and "Did the dog get on the sofa?" were all correct (1.1-2.6 s; the last answered "I don't know"). With `?nano=off` the digest and the same four were correct and labelled "Cloud · Gemini" (0.9-1.7 s). The strip showed "0 answers on-device · 5 in cloud". A first Nano run called the cat the false alarm; the header now lists false alarms by name apart from real events, which fixed it.
  - **Tests:** `npm --prefix web test` → 102 files, 1061 tests passed; `npx tsc --noEmit` clean.
  - **Final review (fresh reviewer):** with fixes. Fixed: Ask re-fetches the last 24 h on each question; the digest window moves and reloads when a hidden hub tab is shown again. Deferred minors: the tally also counts superseded calls (StrictMode double call in dev); "N earlier events not shown" wording; rule names and rooms are not length-capped in the header; two hub tabs share one last-seen key; heading time is locale vs the log's 24 h.
  - **Rulings:** tally lists capped at 12 with "and N more"; one 24 h query serves Ask and digest; the card renders only when the hub is given a text assistant (OwnerHub does); seeding by emulator script, not app code; header splits real events from named false alarms.
  - **Note:** Nano sometimes appends "The log covers the last 24 hours" to a correct answer (cosmetic).
