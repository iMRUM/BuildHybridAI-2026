# P50: Judge-session cost model and caps (design)

Queue item: `docs/queue/items/P50-judge-session-cost-model-and-caps.md`. Date: 2026-11-22.

## Intent and why

From Mon 2026-11-23 until judging ends (2026-12-16) every cloud call a judge triggers on `hearthguard-2026.web.app` is billed. We measure what a judge session and a household-day really cost, with and without Nano, and set limits that never block a judge but stop runaway spend: one tab left open for days, or someone hammering the public URL.

## Goals, non-goals, anti-goals

- **Goals:** measured $ per judge session (Nano / no Nano) and per household-day, written to `docs/evidence/cost.md` and the item Log; every cloud call in the app under a browser cap; a server-side ceiling the browser cannot reset; a budget alert on `hearthguard-2026` that matches the numbers; all set and checked.
- **Non-goals:** P14's demo household (not built yet; the session script uses today's flows); changing models or prompts (P46 settled them).
- **Anti-goals:** a cap or rate limit a judge can hit during an honest session; anything that disables billing on the project (that would take Hosting and Functions down while judging runs).

## Constraints

- Measurement runs on the quota project `fbailogic26vrt-3058` via `build:quota` (hosting only, never functions), and must finish before Mon 2026-11-23 23:59 PT. After that, nothing runs there.
- Hosted quota pages open in the owner's Chrome profile (the lab profile blocks non-Google sites). Console steps on `hearthguard-2026` go through Chrome; the owner makes any purchase decision.
- Prices: `tools/harness/src/pricing.ts` (Gemini Standard, checked 2026-11-21); add TTS and the check-in model if missing, with source and date.
- `web/src/inference/router` may change (P34 has released it).

## Current state

- `web/src/inference/router/cap.ts`: `CloudCaps` per hub browser (localStorage): 300 cloud-vision frames and 500 cloud calls a day. It covers only the router (visual confirmation, cloud vision, audio check).
- Not capped: text assistants when they fall back to the cloud (digest, Ask, rule writer; `web/src/inference/text`), the fall check-in classifier (`web/src/checkin/cloudCheckin.ts`), TTS (`web/src/voice/tts.ts`).
- Budget alert "hearthguard": ₪30/month (about $8), 50/90/100% (`docs/firebase.md`).
- AI Logic per-user rate limit: default 100 RPM (Cloud console, Firebase AI Logic API quotas).

## Approaches

1. **Browser caps only.** Extend `CloudCaps` to all calls. Cheap, but a new profile or cleared storage resets it: no protection against deliberate abuse.
2. **Server-side limit only** (lower per-user RPM, project daily quota). A true ceiling, but a per-minute limit alone still allows a tab running all day.
3. **Both, plus a cost ledger for measurement** (chosen, the builder's call after the owner said "go ahead with your recommendations"). The browser cap bounds one honest household per day; the per-user RPM and a project-level daily request quota on the Gemini API bound everyone together; the budget alert tells the owner. A Remote Config switch lets the owner turn cloud calls off from a phone without a deploy.
   - Rejected: a budget-triggered function that disables billing. It would break the judged app.

## Design

### 1. Cost ledger (measurement)

- One small module records each cloud call: kind (`visual`, `vision`, `audio`, `alertText` if separate, `digest`, `ask`, `ruleWriter`, `checkin`, `tts`), model, `where` (device or cloud for text assistants), input and output tokens from the response's `usageMetadata`, and $ from the pricing table. On-device calls are logged with $0.
- Kept in localStorage per day. Readable from the console (`window.hearthguardCost` or similar) and shown only with `?costlog=1`; invisible to judges otherwise.
- Pricing for the web app comes from one shared table (move or reuse `pricing.ts` so the harness and the app agree).

### 2. Unified browser cap

- `CloudCaps` counts every cloud call, not just router calls. Text assistants check the cap only when they would go to the cloud. When the cap is reached they say so plainly ("Daily cloud limit reached; try again tomorrow"), and the router keeps failing open as today.
- Limits are read from Remote Config (`cloud_daily_calls`, `cloud_daily_frames`), with the code defaults as fallback, plus a `cloud_enabled` boolean kill switch (default true). Values are set from the measurement: at least 10x a no-Nano judge session, and low enough that a full day at the cap stays inside the budget.

### 3. Server-side ceiling (console, `hearthguard-2026`)

- Firebase AI Logic API per-user rate limit lowered from 100 RPM to a value at least 3x the busiest minute seen in the measured session (expected around 20 RPM).
- A project-level daily request quota on the Gemini API (`generativelanguage.googleapis.com`, generate-content requests per day), if the console allows lowering it, sized so a full day at the quota costs no more than about $2 at measured prices. If the quota cannot be lowered, say so in the evidence file and rely on the RPM limit plus the alert.
- Budget alert: keep "hearthguard"; add a lower threshold (for example 25%) so the owner hears early. Exact numbers come from the measurement and go to the owner for acceptance.

### 4. Measurement runs (quota build, owner's Chrome profile)

A judge session, scripted from today's flows (P14 not built):
- open the hosted quota app, continue as guest, start the hub;
- play each bundled clip once: fire, stove, cat (custom rule), fall (with check-in), baby crying, smoke alarm, glass;
- one digest, one Ask, one rule written in plain English, one spoken alert (TTS);
- run once with Nano and once with `?nano=off` (cloud vision consent on).

A household-day: hub idle with the webcam for 30 minutes in each mode, extrapolated to 24 h, and compared with the cap ceiling (the worst case).

Output: `docs/evidence/cost.md` (tables: calls, tokens and $ per kind, per session and per day, both modes; the chosen caps and why) and the raw ledgers in `docs/evidence/runs/`.

### 5. Acceptance

The owner sees the numbers and the proposed caps, RPM and alert in one message and accepts or adjusts them; then they are set on `hearthguard-2026` (Remote Config publish and console) and checked: values read back, and a capped call shows the limit message.

## Left to the builder

Exact ledger API and storage key; which kinds are separate; the console path for the daily quota; tests (TDD for the cap and ledger changes).

## Chain instructions

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-22-p50-judge-session-cost-design.md` in place of `superpowers:writing-plans`.
- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P50` first, which closes the item and then finishes the branch.
