# P33 — Generate missing demo clips on the quota

Status lives in the index (`../README.md`), not here.

## Why

The owner has not filmed the staged fall or the attended fire (P04 is waiting). Without them P14 and P19 stay blocked. The quota account can generate them free, but only until **Mon 2026-11-23 midnight PT**; after that, use is billed to the owner.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §10.4 (demo footage generation)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §3 (content rules: no third-party logos, licensed media)
- `docs/queue/items/P04-demo-footage-and-sounds.md` (the shot list is in the Log on branch `P04-demo-footage-and-sounds-items-p04-demo-f`)
- `docs/firebase.md` "Quota project"

## Decided

- Generate on the quota account only, and finish before 2026-11-23 midnight PT.
- The cat clip stays real footage filmed by the owner.
- Generated clips are disclosed as synthetic test footage in `assets/LICENSES.md`.
- This is asset tooling outside the app. Veo is not in Firebase AI Logic, so it is called directly; the app's runtime AI is unchanged.

## Open question

Which video model and API does the quota account allow (Veo on Vertex AI or the Gemini API)? Which prompts give clips that the harness scores correctly (Nano and cloud), at a size P14 can bundle?

## Done when

- The `fall` and `fire-attended` clips (at least 2 variants each) are delivered where P04 expects owner footage (`assets/.cache/owner/` in the P04 worktree), each under 5 MB.
- A harness run scores them: `person-fallen` matches on the fall clips, and the attended-fire clips give `unattended-fire` no match with `personPresent` true.
- `assets/LICENSES.md` (on the P04 branch) lists them as synthetic, with the model and date.
- The generation script is in `tools/clipgen/` with a README, and no account address or secret is in the repo.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` after a review of the Devpost site (spec §10).
