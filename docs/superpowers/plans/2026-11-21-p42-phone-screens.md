# P42 Phone Screens Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the phone screens (camera node, alerts feed, alert detail, household, join) to the Lamplight brief, with a live escalation countdown on critical alerts.

**Architecture:** Restyle in place: keep components, routes and deps injection; change markup where the brief needs it, rewrite `alerts.css`, `node.css`, `household.css` on P40 tokens, and add one pure helper (`escalationLine`) plus a `Countdown` component.

**Tech Stack:** React + TypeScript (Vite), Vitest + Testing Library, plain CSS on tokens in `web/src/styles.css`.

**Spec:** `docs/superpowers/specs/2026-11-21-p42-phone-screens-design.md`; brief `docs/design/brief.md` §2, §3, §5, §7, §8; mockup `docs/design/directions/reading-lamp-alert-{light,dark}.png`.

## Global Constraints

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P42` first.
- English UI, sentence case; no all-caps labels, no eyebrow labels, no monospace for data.
- Red (`--crit*`) only for danger. `--crit` is a fill only; critical text on cards uses `--crit-text`, rings `--crit-line` (`tokens.test.ts` enforces).
- Only the live node preview animates (`.awake`); transitions list properties explicitly (never `transition: all`).
- Touch targets ≥ 44 px; alert ack buttons 52 px.
- No CDN fonts, no third-party icons or media; SVG drawn for this project only.
- No browser `alert()`/`confirm()`.
- Tests: `cd web && npm test`; build: `cd web && npm run build`.

## Review Focus

1. Event with `createdAt === null` (just written, server timestamp pending): countdown must not show NaN; it shows the full delay ("0:60" → format as "1:00").
2. Countdown past the deadline with `escalatedAt` still null: "Sending to Dana…", never a negative time.
3. Ack arriving while the countdown is shown (live doc update): countdown box disappears, the 1 s timer stops.
4. Secondary profile without a display name: falls back to "your backup contact", never "undefined" or an empty name.
5. Anonymous (guest/demo) user on alert detail: no `watchProfiles` subscription (the rules refuse it); the line uses the no-backup branch.

---

### Task 1: `escalationLine` helper

**Files:**
- Create: `web/src/ui/alerts/escalation.ts`
- Test: `web/src/ui/alerts/escalation.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type EscalationInput = {
    severity: EventDoc["severity"]; ack: EventDoc["ack"];
    createdAtMs: number | null; escalatedAtMs: number | null;
    escalateAfterSec: number; backupNames: string[]; // secondary members' display names ("" if unnamed)
    viewerRole: "primary" | "secondary";
  };
  export type EscalationLine =
    | { kind: "none" }
    | { kind: "countdown"; who: string; remaining: string }   // remaining "m:ss"
    | { kind: "sending"; who: string }
    | { kind: "sent"; who: string; at: string }             // at "HH:MM" via toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})
    | { kind: "came-to-you" }
    | { kind: "no-backup" };
  export function escalationLine(i: EscalationInput, now: number): EscalationLine;
  export function formatRemaining(ms: number): string; // ceil to seconds, clamp ≥ 0, "m:ss"
  ```
- Rules: `none` unless severity `critical` and `ack === null`. `escalatedAtMs != null` → viewer secondary ? `came-to-you` : `sent`. No backups → `no-backup`. `who` = the single non-empty name, else "your backup contact" (1 backup, unnamed) or "your backup contacts" (2+). Deadline = `(createdAtMs ?? now) + escalateAfterSec*1000`; `now >= deadline` → `sending`, else `countdown`.

- [ ] **Step 1: Write failing tests** `escalation.test.ts`: one `it` per branch — `none` for warning; `none` when acked; `countdown` with `{who:"Dana", remaining:"0:42"}` for createdAt=0, delay 60, now=18_000; `remaining:"1:00"` when createdAt null; `sending` at now=60_000 and at 200_000; `sent` with `who:"Dana"`; `came-to-you` for viewerRole secondary; `no-backup` for `backupNames: []`; `who:"your backup contact"` for `[""]`; `who:"your backup contacts"` for `["Dana","Sam"]`; `formatRemaining(41_001)` → `"0:42"`, `formatRemaining(-5)` → `"0:00"`, `formatRemaining(125_000)` → `"2:05"`.
- [ ] **Step 2:** `npx vitest run src/ui/alerts/escalation.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement `escalation.ts`.
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5:** Commit `feat(P42): escalationLine helper`.

### Task 2: Alert detail (red block, countdown, ack area)

**Files:**
- Modify: `web/src/ui/alerts/AlertDetail.tsx`, `web/src/ui/alerts/alerts.css`
- Create: `web/src/ui/alerts/Countdown.tsx`
- Test: `web/src/ui/alerts/alerts.test.tsx`

**Interfaces:**
- Consumes: Task 1 `escalationLine`, `formatRemaining`; `watchProfiles(db, hid, cb, onError)` and `ProfileDoc` from `household/members`; `Household` from `household/household`.
- Produces: `DetailDeps` gains
  `household?: Pick<Household, "members" | "settings" | "myRole">` (used when `hid` is given; default `{ members: {}, settings: DEFAULT_SETTINGS, myRole: "primary" }`) and `watchProfiles?: typeof watchProfiles`. `WithHousehold` passes the resolved household down.
- `Countdown({ event, household, names, now? })`: renders nothing for `none`; otherwise `<p className="escalation" role="status">` with copy:
  - countdown: `If nobody answers, {who} gets this alert in <span className="tabular">{remaining}</span>.`
  - sending: `Sending to {who}…` · sent: `Sent to {who} at {at}.` · came-to-you: `Nobody answered in time, so this came to you.`
  - no-backup: `No backup contact yet.` plus, for primaries, ` <Link to="/household">Add one</Link>`.
  Owns a 1 s `setInterval` only while kind is `countdown` or `sending` (cleared on unmount / kind change). Accepts `clock` for tests.
- Profiles subscription lives in `DetailBody`: skipped when the user is anonymous or not `mine`; `names` = profiles of uids whose role is `secondary`, `displayName ?? ""`.

Markup per spec "Alert detail": `<header className="alert-head sev-{severity}">` containing `<span className="sr-only">Critical alert</span>` (critical only), `<p className="alert-meta">{room} · {HH:MM}</p>` (createdAt null → "just now"), `<h1>{ruleName}</h1>`, alert text `<p className="alert-text">` **inside** the header. Then media, verdict line, `<Countdown>`, ack buttons (`.ack-buttons`, Seen it primary + False alarm), Read aloud (`button.block`, not `.compact`). Acked: `<p className="acked">Marked {label} {ago}</p>`. Remove the `.alert-sev` span from the detail.

CSS: `.alert-head.sev-critical { background: var(--crit); color: var(--crit-fg); }` full bleed on phones (negative inline margin equal to container padding at ≤ 480 px), `h1` Literata `--t-xl`, meta `--t-sm` 600; non-critical header `--card` + `--line`, warning meta `color: var(--warn)`. `.escalation`, `.acked`: `--soft`, `--r-md`, padding `--s3`. `.ack-buttons button { min-height: 52px }`, stack only at `max-width: 360px`. Back link `min-height: 44px; display: inline-flex; align-items: center`.

- [ ] **Step 1: Update/add failing tests** in `alerts.test.tsx`:
  - `"critical detail shows the red block with room, clock time, title and text"`: expect `.alert-head.sev-critical` contains `"Kitchen · "`, `heading {name: ruleName}`, alert text, and `getByText("Critical alert")`.
  - `"counts down to the backup contact"`: deps `household: { members: { u1: "primary", u2: "secondary" }, settings: { unattendedWindowSec: 120, escalateAfterSec: 60 }, myRole: "primary" }`, `watchProfiles` stub giving `[{uid:"u2", displayName:"Dana"}]`, event createdAt = NOW-18_000 → text `If nobody answers, Dana gets this alert in 0:42.`; with fake timers advance 1 s → `0:41`.
  - `"hides the countdown once acked"`: push a live update with `ack` set → no `.escalation`, shows `Marked Seen`.
  - `"says sent after escalation"` and `"tells a backup contact it came to them"` (myRole secondary).
  - `"guest: no profile subscription"`: auth user `isAnonymous: true`, `watchProfiles` spy not called, shows `No backup contact yet.`
  - Fix existing assertions that relied on the severity label.
- [ ] **Step 2:** `npx vitest run src/ui/alerts` → new tests FAIL.
- [ ] **Step 3:** Implement `Countdown.tsx`, `AlertDetail.tsx` changes, CSS.
- [ ] **Step 4:** `npx vitest run src/ui/alerts` → PASS.
- [ ] **Step 5:** Commit `feat(P42): alert detail red block and escalation countdown`.

### Task 3: Alerts feed

**Files:** Modify `web/src/ui/alerts/AlertsScreen.tsx`, `web/src/ui/alerts/PushCard.tsx`, `web/src/ui/alerts/alerts.css`; Test `alerts.test.tsx`.

**Interfaces:** Produces `whereLabel(e: EventDoc): { text: "On the laptop" | "Cloud confirmed" | "Heard in the cloud"; cls: "badge-device" | "badge-cloud" }` (exported from `AlertsScreen.tsx`, replaces `where`): cloud+device → Cloud confirmed; cloud only → Heard in the cloud; else On the laptop.

Row markup: `<Link className="alert-row sev-{severity}{open-critical}{muted}">` where `open-critical` = ` open` when severity critical and no ack; title `<strong className="alert-row-title">{ruleName}</strong> <span className="muted">{room}</span>`; alert text; meta `<span className="alert-meta tabular">{HH:MM} · {ago}</span>`; tags. Drop the uppercase `.alert-sev` span. PushCard root gets `className="panel push-card"`.

CSS: rows `--card`/`--line`, padding `--s3 --s4`, `min-height: 44px`; `.alert-row.open { border-left: 4px solid var(--crit); }` and `.alert-row.open .alert-row-title { color: var(--crit-text); }`; `.alert-row.sev-warning { border-left: 4px solid var(--warn); }`; hover/focus `border-color: var(--accent-line)` with `transition: border-color var(--dur-fast) var(--ease-out)`. Badge fills: `.badge-device { background: var(--device-bg) }`, `.badge-cloud { background: var(--cloud-bg) }` scoped under `.alerts`.

- [ ] **Step 1: Failing tests:** `"unanswered critical rows are open, answered ones quiet"` (class `open` present/absent); `"where badges read On the laptop / Cloud confirmed / Heard in the cloud"` using `dv()`/`cv()` fixtures; `"no uppercase severity label"` (`queryByText("critical")` null). Update old badge-text assertions.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** `npx vitest run src/ui/alerts` → PASS.
- [ ] **Step 5:** Commit `feat(P42): alerts feed restyle`.

### Task 4: Camera node (live view)

**Files:** Modify `web/src/ui/node/NodeScreen.tsx`, `web/src/ui/node/node.css`; Create `web/src/ui/node/NodeEmptyArt.tsx`; Test `web/src/ui/node/NodeScreen.test.tsx`.

**Interfaces:** `NodeEmptyArt(): JSX.Element` — inline SVG, `aria-hidden`, `currentColor` (styled `--accent-line`), a phone outline with the lantern mark from `docs/design/mark-mono.svg` inside it, ~96 px.

Markup: header `<div className="node-head"><h1>{info.room || info.name}</h1>{info.room && <p className="muted">{info.name}</p>}</div>` (the "Camera node" h1 remains only on unpaired/loading/error states). Running: `<div className={"node-preview" + (st.state === "live" ? " awake" : "")}><video …/></div>`; pill text for `live` becomes `"Watching"` with `<span className="dot glow-static" aria-hidden />`; other STATUS texts unchanged. Meta lines in `<ul className="node-meta">`. Stop = `button.block` (secondary), Start = `button.primary.block`. Unpaired: `<NodeEmptyArt />` above the existing `Empty` copy.

CSS: `.node button { min-height: 52px }`, segmented labels 44 px, `.node-head h1` `--t-xl`, preview `--r-md` with `overflow: hidden`; pill colors: live `--accent-line` text on `--soft`; connecting/reconnecting `--warn`; can't-connect/hub-not-answering `--crit-text` / `--crit-line` (no `--error-bg` fill); drop the `--ok` green.

- [ ] **Step 1: Failing tests:** `"heads the screen with the room name"` (heading "Kitchen", text camera name); `"only the live preview breathes"` (`.node-preview.awake` when state live, absent when connecting); `"live pill says Watching"`; `"unpaired shows the drawn art"` (`container.querySelector("svg")`). Update tests asserting the old "Camera node" heading/"Live" text on the running screen.
- [ ] **Step 2:** `npx vitest run src/ui/node` → FAIL. **Step 3:** Implement. **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(P42): camera node live view`.

### Task 5: Household and join

**Files:** Modify `web/src/ui/household/HouseholdScreen.tsx`, `JoinScreen.tsx`, `household.css`; Tests `HouseholdScreen.test.tsx`, `JoinScreen.test.tsx`.

**Interfaces:** Role display map `{ primary: "Primary", secondary: "Backup" }` rendered as `<span className="pill">`.

Household markup: `<h1>Household</h1>` then `<section className="panel">` blocks with `<h2>`: "Members" (list), "Backup contacts" (invite button, invite box, open invites; primaries only), "Escalation" (the delay field, primaries only). Buttons in rows `min-height: 44px`. `.invite-link` uses body font (remove monospace), `word-break: break-all`.
Join markup: every variant is `<section className="join panel">` with `<Mark size={40} />` from `web/src/ui/shell/Mark.tsx`; open variant adds `<h1>Join {ownerName}'s household</h1>` above the existing sentence; Accept gets `className="primary"`; buttons 44 px+.

- [ ] **Step 1: Failing tests:** household `"shows roles as Primary and Backup"`, `"groups members, backup contacts and escalation in sections"` (`getByRole("heading",{name:"Members"})` etc.), `"invite link is not monospace"` is CSS-only — skip; join `"open invite has a heading with the owner's name"` and `"Accept is the primary action"` (class `primary`). Update assertions that matched role text `secondary`.
- [ ] **Step 2:** `npx vitest run src/ui/household` → FAIL. **Step 3:** Implement. **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(P42): household and join restyle`.

### Task 6: Verify, screenshots, guidelines

**Files:** Create `docs/design/p42/*.png`; Modify `docs/design/contrast-pairs.json` only if a new token pair was introduced.

- [ ] **Step 1:** `cd web && npm test` → all pass; `npm run build` → succeeds; `node scripts/contrast-check.mjs docs/design/contrast-pairs.json` (repo root) → all pass.
- [ ] **Step 2:** Playwright screenshots against the emulators at 412×915, light and dark (`colorScheme`), following the P40 lessons in `docs/queue/knowledge-log.md` (playwright@1.57.0 in the scratchpad, `executablePath` chromium-1255, `web/.env.local` symlinked from the main checkout): node idle, node live (fake media stream flag), feed with a critical + warning row, critical detail with countdown, household, join. Save to `docs/design/p42/`. Read each image and fix visual defects.
- [ ] **Step 3:** Run the `web-design-guidelines` skill (`.claude/skills/web-design-guidelines`; install with `./scripts/install-design-skills.sh` if missing) over the five screens; fix findings or list them as deferred for P43.
- [ ] **Step 4:** Pixel 7a: if `adb devices` lists it, capture node and critical alert in both themes with `adb exec-out screencap -p`; otherwise ask the owner (AskUserQuestion wait: Done / Not now).
- [ ] **Step 5:** Commit `docs(P42): screenshots`.
