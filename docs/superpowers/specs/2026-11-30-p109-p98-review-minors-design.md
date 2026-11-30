# P109 — P98 review minors (design)

Approved by the owner 2026-11-30. Small change.

## Intent

P98's final review left five minor findings in the offline TTS tools. The billing help text misleads anyone running against a billed project; the rest are small correctness gaps. Not judge-facing. No billed calls, no hosted deploy.

## Approaches

One sensible way: fix each finding where it lives, with a test that fails first. A shared refactor of the tools was rejected: they are offline helpers near retirement, and wider changes risk more than they fix.

## Design

1. **Billing flag help.** `tools/clipgen/generate.py` and `tools/mediagen/generate.py`: `--i-know-its-billed` help becomes "allow billed calls: after the quota deadline, or on any project but the quota one". Mediagen today only checks the deadline (`cg.check_deadline`); it also calls `cg.check_project()` before any request, so a non-quota project needs the same opt-in as clipgen (owner approved this addition). Tests in `tools/clipgen/generate.test.sh`: both `--help` outputs name "any project but the quota one"; mediagen refuses a non-quota project without the flag (exit 3, no request sent).
2. **Voices report count.** The header line in `tools/voiceeval/src/voicesPage.ts` moves to a pure helper in `voices.ts` that takes the number of phrases actually run (from `voiceJobs`), not `PHRASES.length`. Test in `voices.test.ts`: `phrases=2` gives "2 phrases per voice".
3. **Empty spoken text.** A clipgen TTS prompt whose text after the first ": " is empty ("Shout: ") is refused with an error naming the clip, before any request. Test in `generate.test.sh`.
4. **Style colon.** `ttsParts` in `tools/voiceeval/src/cloud.ts` strips a trailing ":" (and surrounding space) from the style, as clipgen's `split_style` does, so "Say calmly:" is sent as "Say calmly". Test in `tts.test.ts`.
5. **README.** `tools/voiceeval/README.md` notes that `generate()` makes only missing clips, so a rerun keeps clips made on the retired 3.1 model; delete them to regenerate on 3.8.

## Done when

- Items 1-4 each have a test that failed first and now passes; item 5 is in the README.
- `bash tools/clipgen/generate.test.sh` and `npm --prefix web run test:voiceeval` pass.

## Chain notes

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P109` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
