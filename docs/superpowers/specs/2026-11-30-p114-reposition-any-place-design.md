# P114: Reposition for any place you care about (short design)

Item: `docs/queue/items/P114-reposition-for-any-place-you-care-about.md`. Spec §12 (repositioning), §8 (privacy, kept).

## Intent

Hearthguard is reworded from "a private home-safety monitor for a household caregiver" to "a private AI camera
for any place you care about". Custom rules lead: **turn any phone into a camera and tell it what to watch for.**
Home safety (fire, falls, baby, cat) is one use among beach, field, wildlife, classroom. The wording must be live
before the voiced showcases (P115-P117) and the video (P19) are captured. Deadline 2026-11-30 14:00 PT.

## Goals, non-goals, anti-goals

- Goals: PRODUCT.md, `docs/design/brief.md`, the README pitch and every visible "home / household / caregiver"
  string on the first screen, mode picker, demo picker, hub and household/join screens read right for a beach or
  a classroom.
- Non-goals: renaming code identifiers (`household`, `HouseholdScreen`, routes like `/household`), the data
  model, layouts, the mark, the name. Built-in home rules and their copy ("Unattended fire", "Living room") stay.
- Anti-goals: weakening or blurring the privacy promise or the on-device vs cloud proof; making the app sound
  like surveillance; breaking a test-pinned string without updating its test.

## Approaches

- **Chosen: edit the strings in place, after an Impeccable `clarify` pass** over the listed screens. Small,
  reviewable, matches how the app already holds its copy.
- Rejected: a shared copy module or i18n layer (more moving parts than the deadline allows, no second language).

## Decided (owner, 2026-11-30)

- Vocabulary: "Devices + People".
  - Privacy wording: "home" → **your devices**. "Pictures stay on your devices unless something is probably
    wrong." "N frames left your devices, with a reason." "Frames stay on this laptop" where it is about Nano.
  - The people screen and its menu item: "Household" → **People** (route stays `/household`). "Household ready"
    → a neutral status ("Ready"/"Set up"), "Loading household…" → "Loading…".
  - Hub status: "All quiet at home." → "All quiet." "Ask about your home" → "Ask about your cameras" (builder's
    wording within this rule). "What the home is watching for" style copy → "what your cameras watch for".
  - Join screen: "invited to a household" → "invited to watch with <owner>" style; "if nobody at home answers"
    → "if nobody answers in time".
- Pitch, one line: **Turn any phone into a camera and tell it what to watch for.** Second line where there is
  room: "A private AI camera for any place you care about: a kitchen, a beach, a field, a classroom."
- Demo picker group "At home" stays (those cameras are in a home); the picker's intro, if it frames the demo as a
  household, is reworded.
- README: opens with the pitch and custom rules (rubber duck / any phone becomes a camera, waves, cat); the
  friend's-house fire becomes one paragraph lower down; the smoke-detector disclaimer and privacy section stay.
- PRODUCT.md: copied from the root's untracked copy into this branch, Users / Product Purpose / Positioning
  rewritten (primary user: anyone with a place they care about; caregiver is one persona). Brief §1 gains an
  amendment line for the audience; the lamplit look is unchanged.

## Left to the builder

- Exact wording of each string, through Impeccable `clarify` (sentence case, plain verbs, brief §1 voice).
- Any further home-only strings found in the screens listed (grep), with the same rules.
- Updating tests that pin changed strings.

## Done when

As the item says: docs describe the new audience; the screens read right for a non-home place after `clarify`;
README pitch matches; `cd web && npm test` passes; deployed from master and checked in the live bundle.

## Session lines

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P114` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip
  `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of
  `superpowers:writing-plans`.
