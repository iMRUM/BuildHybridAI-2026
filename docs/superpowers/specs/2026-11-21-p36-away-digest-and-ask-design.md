# P36 — Away digest and Ask-your-home (design)

Queue item: `docs/queue/items/P36-away-digest-and-ask-your-home-prefer-on.md`. Project spec §10.3, §5.3.

## Session instructions (carry into the plan)

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P36` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Intent

Today the app uses only `ONLY_ON_DEVICE` (frames) and `ONLY_IN_CLOUD` (confirmations, audio), so a judge never sees the SDK's own hybrid mode. A text-only digest and Q&A over the event log can use `PREFER_ON_DEVICE` without breaking the frame-privacy rule: private on Nano, still working without it. This answers the Technological Implementation criterion directly.

## Goals

- A "While you were away" digest on the hub and an Ask box ("Did anything happen in the kitchen today?").
- Each answer is labelled "On-device (Gemini Nano)" or "Cloud", taken from the SDK's `response.inferenceSource` (`on_device` / `in_cloud`, firebase/ai 3.1), never guessed.
- Answers about the demo-shaped event log are correct.
- Text answers are counted in the hybrid strip.

## Non-goals / anti-goals

- No frames, snapshots or clips in any prompt (owner decision). Event records only.
- Not on the phone / alerts view: the phone has no Nano, so it would always be cloud and show nothing hybrid (builder's call).
- No chat history / multi-turn: Nano is single-turn.
- Anti-goal: a fluent digest that miscounts or invents events. Counting is done in code, not by the model.

## Decisions

- **Window (owner, 2026-11-21): since the hub was last seen.** The hub stores (localStorage, per household) the last time the hub tab was visible. The digest covers events since then, capped at 24 h; with no stored time, the last 24 hours. The heading says the window ("Since 08:14 yesterday · 9 events"). The stored time updates while the tab is visible and on `visibilitychange` to hidden, so reopening the tab shows what happened while it was hidden or closed.
- **Approach (owner, 2026-11-21): compacted log, one call each.**
  - Code turns events in the window into short lines, newest first: `14:02 Kitchen · Unattended fire (critical) · confirmed in cloud · not acknowledged`. Status words come from event fields (`status`, `ack`, `cloud`, `escalatedAt`); a dismissed cloud verdict reads "dismissed as false alarm".
  - Repeats of the same rule in the same room are merged: `Cat on counter ×4 · Kitchen · 09:10–11:40`.
  - Code prepends exact tallies: total events, per room, per rule, how many confirmed / dismissed (false alarms avoided) / unacknowledged.
  - Budget: estimate tokens as chars/4 and keep the log under about 6k tokens (Nano's limit is about 9k; the rest is the instructions, the question and the answer). If over, drop the oldest non-critical lines first, then the oldest critical ones, and add "N earlier events not shown". The tallies always cover the whole window.
  - Digest: one call that asks for 2–4 plain sentences, most serious first, and "Nothing happened" when the window is empty. An empty window needs no call and shows a fixed line.
  - Ask: one call with the question, the current local time, and the same compacted log (window: last 24 h, or since last seen if that is longer, still capped at 24 h). The model is told to answer only from the log and to say it doesn't know when the log doesn't cover the question.
- **Events source.** The digest needs more than the timeline's 50: a separate one-shot query for events with `createdAt` ≥ window start (limit 500), not a change to the timeline hook.
- **Model.** `getGenerativeModel(ai, { mode: PREFER_ON_DEVICE, onDeviceParams: { createOptions: { expectedInputs: [{ type: "text" }] } }, inCloudParams: { model: <Remote Config cloud model> } })` in a new `web/src/inference/text` module, plain text output (no JSON). `?nano=off` forces the cloud path for testing (`ONLY_IN_CLOUD`), matching the existing frame-router switch, so the cloud label can be shown on the laptop too.
- **UI.** A "While you were away" card at the top of the hub's main column: digest text, the device/cloud label and latency, a "Refresh" button, and below it an Ask box (text input + Ask, the answer with its label). A one-line note: "Uses event text only, never camera frames. Without on-device AI, the text is sent to Gemini in the cloud." While a call runs, show a spinner; on error, a short message and retry.
- **Hybrid counter.** The router's stats are frame-oriented; add a small text-assistant tally (on-device answers, cloud answers) shown in the hybrid strip ("2 answers on-device · 1 in cloud"), not mixed into the frame counts.
- **Demo-shaped fixture.** P14 (demo household) is not built yet, so a fixture event log shaped like the demo (unattended fire confirmed and escalated, cat on counter ×3 with bark, person fallen, baby crying, one fire dismissed as false alarm, events in Kitchen, Living room, Nursery, Hallway) lives with the module. Tests use it, and P14 can reuse it as its seed.

## Done when (from the item)

- The hub shows the digest and Ask box. On the laptop with Nano the answer is labelled on-device; in a Chrome profile without Nano (or `?nano=off`) it is labelled cloud and still works.
- Questions about the demo-shaped log get correct answers: checked live (Nano and cloud) with at least "Did anything happen in the kitchen today?", "Was there a fall?", "How many false alarms were avoided?", and a question the log can't answer.
- Unit tests cover compaction, merging, tallies, trimming under the budget, the window from last-seen, and the device/cloud label mapping. Decisions are counted in the hybrid strip.

## Left to the builder

File layout inside `web/src/inference/text` and `web/src/ui/hub/digest`, prompt wording, the exact token estimate, styling consistent with `hub.css`, and whether Refresh also re-runs automatically when the window's event count changes.
