# P37: Plain-English rule writer (short design)

Queue item: `docs/queue/items/P37-plain-english-rule-writer.md`. Project spec §10.3, §5.2.

## Intent

Typing a rule's fields is the slowest part of the product. The user types "tell me if the dog gets on the sofa" and gets a ready draft in the New rule form, reviews it, and saves. Another on-device (Nano) use of Firebase AI Logic.

## Goals / non-goals / anti-goals

- Goal: one sentence fills every field of a custom rule draft; the user reviews before saving.
- Non-goal: editing existing rules by sentence; built-in rules; the `speak` action (P35, not merged; add it to the allowed actions once P35 lands).
- Anti-goal: saving anything the user has not seen; sending frames through `PREFER_ON_DEVICE` (this is text only, so §5.3 holds).

## Approaches

- **A (proposed): "Describe it" box at the top of the New rule form** (`CustomEditor`, new rules only), with a **Write it for me** button that fills the form below. Keeps review and save in the one place that already validates.
- B: a separate "Write a rule" entry in the drawer list that opens the editor prefilled. Adds a screen for no gain.
- Model returns camera/mic ids instead of room names: longer prompt for Nano and invented ids. Rejected.

## Design

- Runs through P36's `createTextAssistant` / `defaultTextAssistant` (`web/src/inference/text`), `PREFER_ON_DEVICE`, JSON output (response constraint on device, response schema in cloud). The form shows "Drafted on this laptop" or "Drafted in the cloud" from the SDK's `inferenceSource`.
- The prompt gives the sentence (capped), the household's room names, the allowed actions (`push`, `sound` with built-in sound names and `on: detecting | hub | all`, `siren`, `escalate`), severities, and modality guidance (things you see → visual, things you hear → audio).
- The draft fills: `detect`, `modality`, rooms, `severity`, `actions`, `cooldownSec`. `name` follows `nameFromDetect`. `confirmInCloud` false, `enabled` true.
- Rooms → sources: the app maps returned room names (case-insensitive, via `roomKey`) to the sources in that room with the right modality (video for visual, audio for audio). No room, or none found → `"all"` with a note such as "No camera in 'Garage'; using all cameras."
- Invalid drafts: not JSON, missing/empty `detect`, or unknown `modality` → the form is left unchanged and shows "Couldn't turn that into a rule: <reason>. Try rephrasing, or fill in the form yourself." Minor problems are repaired with a note: unknown actions dropped, cooldown clamped to 0–86400, unknown severity → info. The result must pass `validateCustomRule` before it fills the form (empty actions are allowed in the form; the existing error shows).
- Tests: prompt builder; reply parser (valid visual, valid audio, not JSON, missing detect, unknown modality, unknown room, bad action, cooldown out of range); `CustomEditor` test with a fake assistant: the dog-on-sofa sentence → Look + living-room camera + push; dog-barks → Listen.

## Done when (from the item)

- "tell me if the dog gets on the sofa" fills a draft with visual modality, a living-room camera, and a push action; saving creates a working custom rule.
- "if the dog barks" gives an audio rule.
- An invalid draft is rejected with a clear message, and tests cover it.

## Left to the builder

Exact prompt wording, file names under `web/src/inference/text` and `web/src/ui/hub/rules`, button and note copy.

## Process lines

- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P37` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-21-p37-plain-english-rule-writer-design.md` in place of `superpowers:writing-plans`.
