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
