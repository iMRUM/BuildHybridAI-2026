# P121 — Rule writer understands places beyond home (design)

Approved by the owner 2026-11-30. Item: `docs/queue/items/P121-rule-writer-understands-places-beyond-h.md`.

- When this reaches superpowers:finishing-a-development-branch, run `/pick done P121` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip superpowers:using-git-worktrees).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Intent

Spec §12 (2026-11-30) repositions Hearthguard as a private AI camera for any place a person cares about. The plain-English rule writer (`web/src/inference/text/rulePrompt.ts`) still says it serves "a home owner", lists "Rooms in this home" and accepts only things sensed "in a home", so a beach, field or classroom rule typed live in the P115-P117 captures or the video may come back `understood: false`.

## Goals / non-goals / anti-goals

- Goal: beach, field and classroom sentences are understood with sensible rooms; gibberish and non-sensing requests (weather, stock market, emails, reminders, greetings) are still rejected.
- Non-goal: detection prompts (`inference/router`, `inference/cloud`) stay unchanged, so accuracy numbers stay valid. Schemas and the `rooms` field name stay.
- Anti-goal: a regression on the 48 existing rule-writer eval cases.

## Approaches

1. **Reword the prompt only (chosen).** Smallest change; the room-to-source mapping (`writeRule.ts`) works on names regardless.
2. Rename `rooms` to `places` across prompt, schemas, parser and eval: churn for no behaviour gain, risks breaking the parser and saved drafts. Rejected.
3. Two prompts (home vs outdoor) chosen from the sources: more code and a guess about the household's kind. Rejected.

## Design

- Prompt wording:
  - Opening: one sentence from a person who watches a place they care about (a home, a beach, a field, a classroom, ...), for Hearthguard, a private AI camera with cameras and microphones.
  - List header: `Places watched here (rooms or areas):` (empty: "(no places set up yet)").
  - `understood`: something a camera could see or a microphone could hear at one of these places, indoors or outdoors; the reject list stays verbatim in substance.
  - `rooms`: "...use an empty list: the rule then covers every place." (was "the whole home"). Keep the sofa/stove inference hint.
- Unit tests (`rulePrompt.test.ts`): no "home owner" / "in a home" / "Rooms in this home"; the outdoor wording and the reject list are present.
- Real-model check (`tools/texteval`): add a household `outdoor` (Beach, Field, Classroom with video+audio sources) and four cases: dangerous waves at the beach → Beach visual; deer in the field → Field visual; someone collapses in the classroom → Classroom visual; gibberish → `ok: false`. Run all rule cases on Nano and cloud before (baseline, on master's prompt) and after; commit results JSON in `tools/texteval/results/`. Cloud calls bill `hearthguard-2026` (few cents).
- Ship: `cd web && npm test` passes; merge to master; deploy Hosting from master; check the new wording in the live bundle.

## Left to the builder

Exact sentence wording of the new cases and prompt lines, within the above; how the texteval page is driven (Playwright or Chrome).
