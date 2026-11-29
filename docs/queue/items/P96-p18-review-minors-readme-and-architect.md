# P96 — P18 review minors (README and architecture wording)

Status lives in the index (`../README.md`), not here.

## Why

Judges read `README.md` and `docs/architecture.md` and may check them against the code. P18's final review left five small wording gaps where the docs say less, or something slightly different, than the code does.

## Sources

- `docs/queue/items/P18-readme-license-and-architecture.md` (Log, 2026-11-29: deferred minors)
- `README.md`, `docs/architecture.md`
- `web/src/inference/cloud/verifier.ts` (frames per cloud check), `web/src/rules/builtins.ts` (`confirmInCloud`), `web/src/inference/router/router.ts` (boxes only for tiles with boxes on)
- `docs/queue/items/P53-custom-rule-eval-beyond-the-home-generated.md` and `docs/queue/items/P69-custom-audio-rules-over-fire-on-forest-sou.md` (the two scoring runs)
- `docs/evidence/cost.md` (per-minute cost)

## Decided

Owner approved adding it (2026-11-29). Docs only, no app code. Land before P20.

## Open question

None beyond wording. Check "Java 21 for the emulators" (README setup) against the firebase-tools release notes, and correct it if wrong.

## Done when

All five are fixed, each against its source:
1. README and architecture say custom rules also send up to 5 frames to the cloud, not only falls (`web/src/inference/cloud/verifier.ts`).
2. Architecture says every built-in has `confirmInCloud`, not only the critical ones (`web/src/rules/builtins.ts`).
3. A note explains that P53's chainsaw/frogs precision (59 / 49) and P69's shipped row (60 / 51) come from different scoring runs.
4. The cost line also quotes the per-minute cost ($0.004 with Nano vs $0.013 without, `docs/evidence/cost.md`).
5. The docs say bounding boxes are returned only for tiles with boxes on (`web/src/inference/router/router.ts`).

Also: the Java version line is checked, and `bash tools/check-doc-links.sh README.md docs/architecture.md` exits 0.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
- 2026-11-29: added from P18's final review (owner chose to queue the deferred minors).
- 2026-11-29: **done** (session `cbe81223-6e60-49bd-93e9-3007af6997e7`). All five minors and the Java line fixed in `README.md` and `docs/architecture.md`, each checked against its source:
  1. Frames: the newest frame for fire and stove, up to 5 for falls and custom rules (`cloudFramesFor`, `verifier.ts`). README step 3, architecture step 6.
  2. `confirmInCloud` is on every built-in (`builtins.ts` `base`). Architecture step 6.
  3. A note under the P69 table: P53's 59 % / 49 % is one repeat (2026-11-22), and P69's 60 % / 51 % pools two repeats (2026-11-23) after dropping frog clip `n8-1` (59 frog clips, not 60). Same model and prompt v5.
  4. Cost adds about $0.004 a minute with Nano vs $0.013 without, and the 3.7 vs 1.5 min session lengths.
  5. Boxes come back only for cameras whose hub tile has boxes on (`boxSources`, `router.ts`). README AI table and Features, architecture step 6.
  - Java: "Java 21 or later". firebase-tools sets `MIN_SUPPORTED_JAVA_MAJOR_VERSION = 21`, so the original line was right but now says "or later".
  - Verified: `bash tools/check-doc-links.sh README.md docs/architecture.md` exits 0. Docs only, so there are no app tests to run.
  - Final whole-branch review (fresh Opus reviewer): 0 Critical, 1 Important (the P69 note left out the dropped frog clip and read like precision / recall), fixed. Deferred minors: architecture step 6 could say audio built-ins are answered by step 7's audio call; the README mermaid label "newest frame or up to 5" is vaguer than step 3. Ruling: the cloud-vision AI table row does not mention boxes. That is an omission, not a false claim, and outside the six fixes.
  - Spec `docs/superpowers/specs/2026-11-29-p96-readme-architecture-minors-design.md`, plan `docs/superpowers/plans/2026-11-29-p96-readme-architecture-minors.md`. Executed natively.
