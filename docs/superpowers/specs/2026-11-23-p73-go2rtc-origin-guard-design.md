# P73 — Tighten go2rtc's API origin: design

Queue item: `docs/queue/items/P73-tighten-go2rtc-s-api-origin.md`. Size: a small change (short design). The owner said "go ahead with your recommendations" (2026-11-23), which approves this design.

**Chain instructions (keep these):**

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P73` first.
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-23-p73-go2rtc-origin-guard-design.md` in place of `superpowers:writing-plans`.

## Intent

`api.origin: "*"` lets any page open in the hub laptop's browser use go2rtc on `127.0.0.1:1984`. Such a page could list streams (with the camera URLs and credentials pasted since P71), watch cameras, or create `exec:` sources, which run commands. Only the hub's own pages should be able to reach it.

- **Goals:**
  - A cross-origin browser request from anywhere except the hub's origins is refused, for both HTTP and WebSocket.
  - The dev hub and the hosted hub keep working unchanged.
  - Local non-browser tools (curl, ffprobe, go2rtc's own web UI on its own origin) keep working.
- **Non-goals:** authentication between local processes; TLS; hardening go2rtc's module list.
- **Anti-goals:** any change the hub's code must make; any secret in the repo; binding anything beyond `127.0.0.1`.

## What go2rtc 1.9.15 can do (checked)

- `api.origin` accepts only `"*"`, or empty.
- When empty, there is no CORS. WebSockets accept no Origin, or an Origin with the same host as the request's `Host` (the port is ignored). The hosted app (`hearthguard-2026.web.app`) would be refused, and dev's HTTP `POST /api/webrtc` from `localhost:5173` would fail CORS.
- Basic auth (`api.username`/`password`, `local_auth`) cannot be used from browser WebSockets, which take no auth headers. It would also need credentials stored in the hub.

## Approaches

- **A. A small origin guard in front of go2rtc (picked).** `tools/go2rtc/guard.py`, stdlib Python asyncio, listens on `127.0.0.1:1984` and forwards to go2rtc's API, now on `127.0.0.1:11984`. Trade-off: one more local process (started by `run.sh`) and roughly 150 lines to own.
- **B. Keep `"*"` and narrow `api.allow_paths`.** It cuts what a hostile page can reach, but the page can still watch cameras and use `/api/ws`. It does not meet *Done when*. Rejected.
- **C. Basic auth.** It cannot cover WebSockets from the browser. Rejected.

## Design

### `tools/go2rtc/guard.py`

- Usage: `python3 -I guard.py [--listen 127.0.0.1:1984] [--upstream 127.0.0.1:11984]`.
- Allowed origins by default:
  - `http://localhost:5173`, `http://localhost:5177`, `http://127.0.0.1:5173`, `http://127.0.0.1:5177`
  - `https://hearthguard-2026.web.app`, `https://hearthguard-2026.firebaseapp.com`
  - the guard's own origin (`http://localhost:1984`, `http://127.0.0.1:1984`)
  - more from the `GO2RTC_ALLOWED_ORIGINS` env var (comma-separated)
- Each accepted connection is handled for one request:
  1. Read the request head (up to 64 KiB, with a timeout). A malformed head gets `400`.
  2. When `Origin` is present and not allowed: `403` with body "origin not allowed by tools/go2rtc/guard.py", close. go2rtc is never contacted.
  3. `OPTIONS` from an allowed origin: answer it here with `204`, `Access-Control-Allow-Origin: <origin>`, `Access-Control-Allow-Methods: GET, POST, OPTIONS`, `Access-Control-Allow-Headers: Content-Type`, `Access-Control-Allow-Private-Network: true`, `Access-Control-Max-Age: 600`, `Vary: Origin`.
  4. Otherwise forward to go2rtc:
     - drop `Origin`, so go2rtc's same-host WebSocket check passes
     - when it is not a WebSocket upgrade, set `Connection: close`, so one connection carries one checked request
     - add `Access-Control-Allow-Origin: <origin>` and `Vary: Origin` to the response head when an Origin was present
     - then pipe both directions until either side closes
  5. When go2rtc cannot be reached: `502` with body "go2rtc is not running behind the guard (tools/go2rtc/run.sh)".

### `go2rtc.yaml` and `run.sh`

- `api.listen: "127.0.0.1:11984"`, with `origin` removed (empty).
- `run.sh` starts go2rtc in the background, then the guard in the foreground. A trap kills go2rtc when the guard exits, and the script exits when go2rtc dies.

### README

"Who can reach it" says what is allowed and why: the allowlist, `GO2RTC_ALLOWED_ORIGINS`, and that non-browser local tools are trusted. The Windows steps run the guard too.

## Testing

- Unit (`python3 -m unittest tools/go2rtc/test_guard.py`), against a fake upstream on a random port:
  - a foreign Origin gets 403 and the upstream sees no connection
  - an allowed Origin GET passes through with ACAO and Vary added, and Origin removed upstream
  - the preflight gets 204 with every CORS and private-network header
  - no Origin is forwarded
  - a WebSocket upgrade is forwarded with Origin removed, and bytes pipe both ways after the 101
  - a non-upgrade request reaches upstream with `Connection: close`
  - a stopped upstream gives 502
  - `GO2RTC_ALLOWED_ORIGINS` adds an origin
- Live (*Done when*):
  - The dev hub adds RTSP, RTMP and HLS stream URLs and a configured name through the guard.
  - From the hosted app, `fetch("http://localhost:1984/api")` and `/api/ws` work.
  - From a foreign origin (an `https://example.com` tab), both are refused.
- `cd web && npm test` still passes; the web code is unchanged.

## Left to the builder

- Timeouts, logging (one line per refusal), exact error wording.
