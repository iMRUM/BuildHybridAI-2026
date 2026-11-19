# P16: Extra built-in rules (short design)

Queue item: `docs/queue/items/P16-extra-built-in-rules-stretch.md`. Project spec §5.2.

## Intent

Add more working built-in rules so the judges see more than the core four. The scope is stretch work: if it isn't done by 2026-11-27, drop it.

## Scope (owner, 2026-11-19)

- **In:** finish the two audio built-ins that already exist but are switched off, **glass breaking / loud crash** and **someone calling for help**.
- **Out, saved for later:** a **stove-left-on** visual rule. At `/pick done P16` it goes back into the queue as its own low-priority item, to build only if time remains before submission.

## Approaches

- **A. Glass and help only (chosen).** Both are audio, so they're checked in the cloud. They're already defined in `web/src/rules/builtins.ts` and have hard negatives in `web/src/inference/cloud/prompts.ts`. What's left is clips, scoring, maybe one prompt revision, and switching them on. A harness run costs cents.
- **B. Also stove left on (rejected for now).** It needs a new on-device prompt and a duration and presence condition. It also needs filmed footage, and the cloud harness can't score the on-device half. It roughly triples the work and competes with P12, P14 and P15.

## Design

1. **Clips.** Add at least 3 positives and 3 negatives per rule to `tools/harness/clips/audio/`. Every clip is CC0, public domain, or generated, and each one is listed in `clips/LICENSES.md` and rebuilt by `clips/build.sh`. Each clip is labelled for both new rules in `manifest.json`.
   - Glass positives: glass shattering, a crash of something heavy, and one far or noisy variant.
   - Help positives: a person shouting "help", a distressed scream, and one far or noisy variant.
   - Negatives: dishes or cutlery, a door slam, normal talking, children playing or cheering, TV or music.
   - The existing clips (`people-talking`, `piano-music`, `room-tone`, `cat-meow` and others) are labelled `false` for both rules where that fits.
2. **Score.** Run `tools/harness` with the active model (`gemini-3.5-flash-lite`) and cloud prompt v2, using repeats. Log precision and recall per rule. The budget guard stays on. Expected spend is under $0.10, so the cap needs no change.
3. **Tune if needed.** If a rule misses the bar, add `CLOUD_PROMPTS` v4 (v1–v3 exist; never edit them), re-score, and if v4 is better, make it `LATEST_PROMPT_VERSION` and update `remoteconfig.template.json`. v4 must not regress smoke-alarm or baby-crying: re-run those rules on v4 too.
4. **Bar (my call):** precision ≥ 0.8 and recall ≥ 0.67 on the labelled set. A rule that passes is switched on (`enabled: true` in `BUILTINS`), so the hub runs it on every mic like the other built-ins. A rule that fails after one tuning round stays off, and the Log says why.
5. **Tests.** Update `builtins.test.ts` and any snapshot of the default rule set. Run the harness unit tests (`npm --prefix web run test:harness`) and the web unit tests.
6. **In the hub.** The hub has no rules list yet; P15 owns that. "Appears as a built-in in the hub" means the rule is on by default and its events show up in the hub. Check one live: play a glass clip near the hub mic on the emulators and see the event.

## Non-goals

- No new UI. No changes to the router, actions or severities. Severities and actions stay as defined: glass is a warning push, help is a critical push plus escalate.

## Left to the builder

- The exact clip sources (searching freesound for CC0 and Wikimedia Commons), the number of repeats, and the wording of v4 if one is needed.

## Session notes

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P16` first, which closes the item and then finishes the branch.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
