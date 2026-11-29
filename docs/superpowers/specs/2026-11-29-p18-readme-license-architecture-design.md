# P18 — README, license and architecture (short design)

Approved by the owner 2026-11-29.

## Intent

Stage One of judging is pass/fail on submission requirements, and judges may judge from the text alone. The repo must explain itself (value, hybrid design, Firebase AI Logic use, evidence, setup) and carry a licence GitHub detects (spec §2 item 2, §3).

## Goals

- `LICENSE`: Apache-2.0 full text, detected by GitHub (shown in About).
- Root `README.md`, in this order:
  1. Title, one-line pitch, the fire story and the value proposition (spec §1).
  2. **Try it**: hosted URL, "Try the demo" with no login, available until 2026-12-16, Chrome with Nano or without.
  3. **How the hybrid works**: a Mermaid diagram (rendered by GitHub) of sources → non-AI triggers → on-device Nano on one frame → cloud confirmation for serious events and all audio → actions/alerts; the privacy promise "video never leaves the home unless something is probably wrong"; why hybrid is essential.
  4. **Where Firebase AI Logic is used**: a table of each use with code pointers (router/on-device check, cloud verifier, audio classification, Live API fall check-in, TTS speak/read-aloud, `PREFER_ON_DEVICE` digest / Ask / rule writer), plus App Check, Remote Config, Firestore, Auth, Functions/FCM, Storage.
  5. **Features**: built-in rules, custom plain-English rules with actions, phone camera nodes, stream URLs, alerts and escalation, dashboard proof (on-device vs cloud, frames that left the home).
  6. **Accuracy**: the per-rule table from `docs/evidence/accuracy.md` (P32/P46/P55), the P53 custom-rules-beyond-the-home table, P69's custom audio rows, text and voice eval claims (P48/P49/P56), honest known weaknesses; link to the full report and `docs/evidence/cost.md`.
  7. **Complements a smoke detector**, never replaces one.
  8. **Setup and run**: prerequisites, clone, `web/` install, Firebase project + App Check debug token in a gitignored `web/.env.local`, emulators, dev server, tests, deploy; pointers to `docs/firebase.md` and area READMEs.
  9. **Disclosure**: no pre-existing code (repo begun 2026-11-17 during the hackathon); built with AI coding assistants (Claude Code); open-source dependencies; media licences in `assets/LICENSES.md` and generated-media lists.
  10. **License**: Apache-2.0.
- `docs/architecture.md`: the longer walk-through (escalation ladder, router decisions, privacy, data model, app modes, Firebase services), linked from the README.
- A secret scan of every tracked file is clean (`tools/check-secrets.sh`), with any hits fixed or explained.

## Non-goals

- Rewriting commit author emails or making the repo public (P20, owner).
- Changing app code. Re-running evals.

## Anti-goals

- Claims the evidence does not support; mocked or invented numbers.
- Secrets, tokens, PII (including the owner's email) in the README.
- Third-party logos or images.

## Approaches

- **A (chosen): self-contained README + `docs/architecture.md` for depth.** Judges see everything required without clicking out.
- B: everything in the README only: too long for the deeper material.
- C: short README linking out: judges may never click through.

## Left to the builder

Exact wording, table trimming, which code pointers best represent each use, Mermaid shape.

## Session rules

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P18` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
