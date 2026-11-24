# P73 go2rtc Origin Guard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Only the hub's own origins (and non-browser local tools) can reach go2rtc's API, over both HTTP and WebSocket.

**Architecture:** `tools/go2rtc/guard.py`, a stdlib asyncio reverse proxy on `127.0.0.1:1984`, checks `Origin` per request against an allowlist. It answers preflights itself and forwards everything else, with Origin removed, to go2rtc's API on `127.0.0.1:11984`. `run.sh` starts both processes.

**Tech Stack:** Python 3.12 stdlib (asyncio, unittest), bash, go2rtc 1.9.15.

**Spec:** `docs/superpowers/specs/2026-11-23-p73-go2rtc-origin-guard-design.md`

## Global Constraints

- You are already in this item's isolated worktree (`.worktrees/P73`). Do not create another worktree.
- Bind everything to `127.0.0.1` only. Use stdlib Python only (no pip), and run it with `python3 -I`.
- The default allowlist is exactly: `http://localhost:5173`, `http://localhost:5177`, `http://127.0.0.1:5173`, `http://127.0.0.1:5177`, `https://hearthguard-2026.web.app`, `https://hearthguard-2026.firebaseapp.com`, plus the guard's own `http://localhost:<port>` and `http://127.0.0.1:<port>`, plus the comma-separated `GO2RTC_ALLOWED_ORIGINS`.
- The 403 body is `origin not allowed by tools/go2rtc/guard.py`. The 502 body is `go2rtc is not running behind the guard (tools/go2rtc/run.sh)`.
- No change to `web/`.
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P73` first.

## Review Focus

1. **Keep-alive smuggling:** a second request on one browser connection must never reach go2rtc unchecked. Pinned by the test `test_plain_request_forwarded_with_connection_close`, which also checks that the guard does not read past the first request.
2. **Origin edge cases:** `Origin: null` (sandboxed iframes, file://), a trailing slash, or mixed case. `null` and anything not exactly in the list is refused, compared case-insensitively on scheme and host. Pinned by `test_null_and_lookalike_origins_refused`.
3. **Slow-loris or oversized head:** a client that never finishes its head gets closed after a timeout, and a head over 64 KiB gets 431. Pinned by `test_oversized_head_rejected`.
4. **go2rtc dies under the guard:** `run.sh` must not leave an orphan guard or an orphan go2rtc. Checked in Task 2 by killing go2rtc and confirming that run.sh exits.
5. **Large SDP bodies:** POST bodies pass through byte for byte after the head. Pinned by `test_post_body_forwarded_intact`.

---

### Task 1: `guard.py` with tests

**Files:**
- Create: `tools/go2rtc/guard.py`
- Test: `tools/go2rtc/test_guard.py`

**Interfaces:**
- Produces:
  - `allowed_origins(port: int, extra: str | None) -> set[str]`
  - `async def serve(listen_host: str, listen_port: int, up_host: str, up_port: int, allowed: set[str]) -> asyncio.base_events.Server`
  - `main(argv)` with the flags `--listen host:port` (default `127.0.0.1:1984`) and `--upstream host:port` (default `127.0.0.1:11984`)

- [ ] **Step 1: Write the failing tests.** Run each against `serve(...)` on port 0, with a fake upstream asyncio server that records each raw request head and replies `HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok`. For an upgrade it replies `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n` and then echoes bytes.
  - `test_foreign_origin_refused_without_contacting_upstream`: `Origin: https://evil.example` gives status 403, the exact body, and 0 upstream connections.
  - `test_null_and_lookalike_origins_refused`: `null`, `https://hearthguard-2026.web.app.evil.example` and `http://localhost:5174` each give 403. `HTTP://LOCALHOST:5173` gives 200.
  - `test_allowed_origin_passes_with_cors_headers`: `Origin: https://hearthguard-2026.web.app`. The response has `Access-Control-Allow-Origin: https://hearthguard-2026.web.app` and `Vary: Origin`, and the upstream head has no `Origin` line.
  - `test_preflight_answered_locally`: `OPTIONS` plus `Access-Control-Request-Private-Network: true` from `http://localhost:5173` gives 204 and the headers ACAO (that origin), Allow-Methods `GET, POST, OPTIONS`, Allow-Headers `Content-Type`, Allow-Private-Network `true`, Max-Age `600`, with 0 upstream connections.
  - `test_no_origin_forwarded`: a plain GET with no Origin gives 200, and the upstream saw it.
  - `test_plain_request_forwarded_with_connection_close`: a GET sent with `Connection: keep-alive`, then a second GET pipelined on the same socket. Upstream sees exactly one request, and its head has `Connection: close`.
  - `test_websocket_upgrade_pipes_both_ways`: an upgrade from an allowed origin gives 101. After the 101, `b"ping"` is echoed back. The upstream head keeps `Upgrade`/`Connection: Upgrade` and drops Origin.
  - `test_post_body_forwarded_intact`: a POST with a 20 000-byte body and Content-Length; upstream receives every byte.
  - `test_upstream_down_gives_502`: the upstream port is closed, giving 502 and the exact body.
  - `test_oversized_head_rejected`: a 70 KiB header gives 431.
  - `test_env_adds_origins`: `allowed_origins(1984, "https://a.example, https://b.example")` contains both and all the defaults.
- [ ] **Step 2: Run, expect FAIL.** `python3 -m unittest tools/go2rtc/test_guard.py` gives ModuleNotFoundError.
- [ ] **Step 3: Implement `guard.py`.** Read the head with `reader.readuntil(b"\r\n\r\n")` under `asyncio.wait_for`, 10 s, limit 64 KiB (`LimitOverrunError` or `IncompleteReadError` on a big head gives 431). Parse header lines case-insensitively. Normalise the Origin to lowercase `scheme://host[:port]`. Rebuild the head for upstream: remove Origin; on a non-upgrade request replace any Connection header with `Connection: close`. Read the upstream response head and insert the CORS lines before the final CRLF when an Origin was present. Then pipe with two tasks until both sides finish. Log one stderr line per refusal: `refused origin=<o> path=<p>`.
- [ ] **Step 4: Run, expect PASS.** `python3 -m unittest tools/go2rtc/test_guard.py` gives `OK`.
- [ ] **Step 5: Commit** `feat(P73): origin guard in front of go2rtc's API`.

### Task 2: config, run.sh, README

**Files:**
- Modify: `tools/go2rtc/go2rtc.yaml`: `api.listen: "127.0.0.1:11984"`; remove `origin`; the comment says the guard owns 1984.
- Modify: `tools/go2rtc/run.sh`: run go2rtc in the background (`"$BIN" "${ARGS[@]}" &`), `trap 'kill $GO2RTC_PID 2>/dev/null' EXIT`, then `python3 -I "$DIR/guard.py" &` with a `wait -n` on both. Exit with the first one's status, which kills the other via the trap.
- Modify: `tools/go2rtc/README.md`: "Who can reach it" (the guard, the allowlist, `GO2RTC_ALLOWED_ORIGINS`, local tools trusted); the Windows steps add `python tools\go2rtc\guard.py`; troubleshooting row "403 origin not allowed" points to `GO2RTC_ALLOWED_ORIGINS`; the port list gains 11984 (internal).

- [ ] **Step 1: Verify.** `bash -n tools/go2rtc/run.sh`. Start `run.sh`, then:
  - `curl -s http://127.0.0.1:1984/api` gives 200 JSON.
  - `curl -s -H "Origin: https://evil.example" http://127.0.0.1:1984/api -w "%{http_code}"` gives 403.
  - `curl -sI -X OPTIONS -H "Origin: https://hearthguard-2026.web.app" -H "Access-Control-Request-Private-Network: true" http://127.0.0.1:1984/api/webrtc` gives 204 with the headers.
  - `curl -s http://127.0.0.1:11984/api` works (internal), and `ss -ltn` shows both ports on 127.0.0.1 only.
  - Kill the go2rtc PID: run.sh exits and port 1984 is free.
- [ ] **Step 2: Commit** `feat(P73): run.sh starts go2rtc behind the guard; README`.

### Task 3: Live check (controller)

- [ ] On the dev hub at `localhost:5173` with the emulators, through the guard, paste the RTSP, RTMP and HLS stream URLs. Each goes live with trigger events. A configured name (`fakecam`) also goes live.
- [ ] In a tab on `https://hearthguard-2026.web.app`: `fetch("http://localhost:1984/api")` returns 200 and `ws://localhost:1984/api/ws?src=fakecam` opens.
- [ ] In a tab on `https://example.com`: the same fetch fails (403, CORS-blocked) and the WebSocket fails.
- [ ] `cd web && npm test` passes. Record the evidence for `/pick done P73`.
