# P34 — Fall voice check-in (Live API): design

Status: approved by the owner 2026-11-21. Queue item: `docs/queue/items/P34-fall-voice-check-in-live-api.md`. Project spec: §10.1, §5.4.

## Chain instructions

- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P34` first.
- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.

## Intent

A fall alert alone tells a caregiver that something happened, not whether the person is OK. After a confirmed `person-fallen` event, the device whose camera saw the fall asks aloud, "Are you OK? Say 'I'm fine' if you don't need help", and listens for about 15 s. This is the clearest Potential Impact story, and it uses the Gemini Live API through Firebase AI Logic (`gemini-3.1-flash-live-preview`, billing not required).

## Goals

- Alerting is never slower than before (owner): primaries are pushed at once, as now.
- "I'm fine" sets outcome `ok`, and no secondary push follows.
- Silence for 15 s (`no-answer`) or "help"/distress (`needs-help`) pushes secondary contacts within 10 s, without waiting the 60 s.
- The alert view shows the outcome and a one-line transcript.
- Works on the hub's camera and on the Pixel 7a phone node.

## Non-goals and anti-goals

- No conversation beyond the one check-in. The session closes when it ends.
- No Live session before a fall is confirmed. Audio leaves the home only for the check-in (spec §6).
- Anti-goal: a check-in failure (no mic, API error, node offline) must never block or delay the normal alert or the 60 s escalation.

## Approaches considered

1. **Chosen: the detecting device runs the session.** For the hub's own sources the hub runs it. For a phone node, the hub sends a `check-in` command over the existing `CommandChannel` (as with `play-sound`), and the phone runs the Live session on its own speaker and mic and replies with the result. The phone already signs in and initialises App Check and AI Logic (`web/src/firebase/app.ts`).
2. Hub runs the session through the node's audio: needs two-way audio over WebRTC (hub→phone playback and phone mic into the Live session), which doesn't exist. Rejected: more work, more failure points.
3. Classify from the transcript with a keyword/text check after the session: works without tool support, but it is brittle on phrasing. Kept only as the source of the displayed transcript.

## Design

- **Trigger.** The hub subscribes to the router's `onConfirmed`. For `ruleId === "person-fallen"` it starts a check-in for that event's source. Once per event.
- **Session (`web/src/checkin/`).** `getLiveGenerativeModel` with response modality audio, a system instruction for the check-in, and `inputAudioTranscription` on. A single function declaration, `report_checkin({ outcome: "ok" | "needs-help" })`. `startAudioConversation` with a `functionCallingHandler` that records the outcome and ends the session. The model speaks the question first, after a text turn telling it to begin. A 15 s listen timer (from the end of the spoken question, or a hard cap of about 25 s overall) yields `no-answer`. The transcript is the user's input transcription, trimmed to one line (≤ 200 chars). Mic/API errors yield outcome `no-answer` with a `reason` note, so the person still gets escalated.
- **Phone node.** A new `check-in` command handler on the node (beside `play-sound`) runs the same session module and replies `{ type: "checkin", outcome, transcript }`. The hub's command timeout for this command is about 40 s. If the node can't be reached or times out, the hub records `no-answer`.
- **Event field.** `checkin: { outcome: "ok" | "no-answer" | "needs-help", transcript: string ≤ 200, at: request.time } | null`. The hub (a primary) writes it once. `firestore.rules`: allow `checkin` in the primary update, only when it is currently absent or null, with a validated shape. The repo helper is `recordCheckin(hid, eventId, result)`.
- **Immediate escalation (Functions).** `onEventWritten` already runs on every event write. Add: when `after.checkin.outcome` is `needs-help` or `no-answer` and the event otherwise qualifies (confirmed, has `escalate`, `escalatedAt == null`, no ack), call `notifyEvent(..., { kind: "escalation" })` right away. The existing claim and lease prevent a double send with the sweep. `shouldEscalate` returns false when `checkin.outcome === "ok"`, so neither the sweep nor the trigger escalates. The escalation message body names the reason ("No answer to the voice check-in" / "Asked for help").
- **Alert view.** `AlertDetail` (and the hub's event list if cheap) shows "Check-in: I'm OK / No answer / Needs help" and the transcript line, or "Checking in…" while a fall event has no `checkin` yet and is under a minute old.
- **Safety net.** If the check-in never writes (hub dies), the 60 s sweep escalates as today.

## Tests

- Web unit: the check-in session controller with a fake Live session, covering the three outcomes (tool call ok, tool call needs-help, timeout → no-answer) and error → no-answer. The node handler and hub dispatch (local source vs node). The repo write.
- Rules (emulator): `checkin` set once by a primary; a second write and a write by a secondary are denied; bad shapes are denied.
- Functions: immediate escalation on `needs-help` and `no-answer`; none on `ok`; the sweep skips `ok`.
- Live verification: on the emulators or the hosted app, a real spoken check-in on the hub, and on the Pixel 7a node.

## Left to the builder

The exact prompt wording, timer details, UI copy and layout, and how the fall is simulated for the live check (e.g. the harness or a debug trigger).

## Amendment 2026-11-21: no Live API (App Check bug)

The live test on the hosted app showed that Firebase AI Logic's Live API cannot run with App Check enforced on the web. `@firebase/ai` 3.1.0 (the newest) sends no App Check token on the Live WebSocket (only `?key=`), and the server closes it with "Firebase App Check token is invalid" ([firebase-js-sdk #10018](https://github.com/firebase/firebase-js-sdk/issues/10018)). App Check enforcement is mandatory for AI Logic and for the hackathon.

Owner's decision: keep the check-in and drop the Live API. The device speaks the question (the browser's `speechSynthesis`; P35 can swap in Gemini TTS), records about 10 s from the mic, and sends the clip once to cloud Gemini through Firebase AI Logic (`generateContent`, which carries App Check). It uses the same cloud model as the verifier, with JSON output `{ outcome: "ok" | "needs-help" | "no-answer", heard }`. Everything else above stands: who runs it, the event field, the rules, immediate escalation, the alert view. `heard` is now Gemini's transcription of the reply, not a paraphrase. The Live API is not used, so the submission must not claim it.
