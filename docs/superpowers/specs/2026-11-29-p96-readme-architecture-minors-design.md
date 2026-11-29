# P96: README and architecture wording minors (design)

Approved by the owner 2026-11-29.

## Intent

Judges read `README.md` and `docs/architecture.md` and may check them against the code. P18's final review left five places where the docs say less, or something slightly different, than the code. Fix them so every claim matches its source. Docs only, no app code. Land before P20.

## Approaches

- **Edit sentences in place, plus one note under the P69 table (chosen).** Both docs keep their shape, and the diff stays small and easy to review.
- A new "Notes on the numbers" section: rejected, because it moves facts away from the claims they qualify.
- Touching only the README: rejected, because architecture step 6 repeats the same gaps.

## Changes

1. **Frames per cloud check** (`web/src/inference/cloud/verifier.ts`, `cloudFramesFor`): the newest frame for fire, attended fire and stove; up to 5 frames for falls and custom rules. README "How the hybrid works" step 3 and architecture step 6.
2. **`confirmInCloud`** (`web/src/rules/builtins.ts`, `base`): every built-in has it. Architecture step 6.
3. **Two scoring runs:** a note under the P69 table. P53's chainsaw/frogs (59 / 49) is one repeat, 2026-11-22. P69's shipped row (60 / 51) is two repeats pooled, 2026-11-23. Same model and prompt v5.
4. **Per-minute cost** (`docs/evidence/cost.md`): about $0.004 a minute with Nano vs $0.013 without. The two sessions ran 3.7 and 1.5 min.
5. **Boxes** (`web/src/inference/router/router.ts`, `boxSources`): returned only for cameras whose tile has boxes on. README AI table row and Features (alerts), architecture step 6.
6. **Java:** "Java 21 or later" (firebase-tools `MIN_SUPPORTED_JAVA_MAJOR_VERSION = 21`, CLI 15.37.0).

## Done when

All six are in, each worded to match its source, and `bash tools/check-doc-links.sh README.md docs/architecture.md` exits 0.

## Session notes

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P96` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
