# P73 — Tighten go2rtc's API origin

Status lives in the index (`../README.md`), not here.

## Why

P17's `tools/go2rtc/go2rtc.yaml` sets `api.origin: "*"`. Any web page open in the hub laptop's browser can therefore call go2rtc on `127.0.0.1:1984`, including `/api/streams` and `/api/ws` with any `src`. Since P71, go2rtc holds the camera URLs pasted into the hub, with their credentials, in memory while it runs. A hostile page could read them or open the cameras. Chrome's local-network-access prompt only partly protects against this.

## Sources

- `tools/go2rtc/go2rtc.yaml` (`api.origin`)
- `tools/go2rtc/README.md` "Who can reach it"
- `web/src/sources/rtsp.ts` (HTTP `/api/webrtc` for configured names, WebSocket `/api/ws` for stream URLs)
- `items/P71-stream-url-sources-rtsp-rtmp-hls-more.md` Log, 2026-11-23 (deferred minors)
- `knowledge-log.md`, 2026-11-23 P71 entry

## Decided

- Owner, 2026-11-23: queue it as a follow-up of P71.
- go2rtc stays bound to `127.0.0.1`, as in P17 and P71.

## Open question

- Can go2rtc 1.9.15 limit CORS and WebSocket origins to a list (dev `http://localhost:5173` and `:5177`, hosted `https://hearthguard-2026.web.app`)? Or does it need `api.username`/`password`, in which case how would the hub send credentials without storing them anywhere shared?
- Does go2rtc check the WebSocket `Origin` header at all, given that CORS does not apply to WebSockets?

## Done when

- A page on another origin cannot call go2rtc's HTTP API or open its `/api/ws`. Show this with a live check from a foreign origin.
- The hub, both dev and hosted, still adds RTSP, RTMP and HLS stream URLs and configured stream names.
- `tools/go2rtc/README.md` "Who can reach it" says what is allowed and why.
- Unit tests pass.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

### 2026-11-23: queued

- Added by `/superbrainstorming` from P71's final review. The owner approved queueing it.

### 2026-11-23: done

- **Spec:** `docs/superpowers/specs/2026-11-23-p73-go2rtc-origin-guard-design.md`. **Plan:** `docs/superpowers/plans/2026-11-23-p73-go2rtc-origin-guard.md`. Session `08ab3728-1de6-485f-90df-856351f59403` (resume with `claude --resume 08ab3728-1de6-485f-90df-856351f59403`). The owner said "go ahead with your recommendations", which approved the design.
- **Finding:** go2rtc 1.9.15 can't hold an origin list. `api.origin` is `"*"` or empty; with it empty, WebSockets accept only same-host origins and there is no CORS, so the hosted hub would be refused. Basic auth can't be sent on a browser WebSocket.
- **Changed:**
  - `tools/go2rtc/guard.py`, a stdlib asyncio proxy, takes over `127.0.0.1:1984`. go2rtc's API moves to `127.0.0.1:11984`, internal only. The guard:
    - serves only `Host: localhost|127.0.0.1:<port>` (`421` otherwise)
    - refuses any `Origin` outside the allowlist with `403`. The allowlist is the dev hub on 5173 and 5177, the hosted `web.app` and `firebaseapp.com`, the guard's own origin, and `GO2RTC_ALLOWED_ORIGINS`.
    - refuses requests that have no Origin but carry `Sec-Fetch-Site: cross-site|same-site`
    - answers CORS and private-network preflights itself
    - removes Origin before forwarding
    - carries one checked request per connection
  - `run.sh` starts go2rtc and the guard together. Either one exiting ends both, and the wait works on macOS's bash 3.2.
  - README "Who can reach it" and troubleshooting are updated. The hub's code is unchanged.
- **Tests:** `python3 -m unittest tools/go2rtc/test_guard.py` passes 16 tests. `npm --prefix web test` gives 143 files, 1749 passed + 1 expected fail (web unchanged).
- **Live check** (Chrome 158, dev hub at `localhost:5173` with the emulators, through the guard):
  - Dev hub: RTSP, RTMP and HLS stream URLs and the configured name `fakecam` all went live with a cloud-confirmed "Unattended fire".
  - From `https://hearthguard-2026.web.app`: `GET /api` returned 200, `POST /api/webrtc` came back readable (CORS ok), and `/api/ws` opened.
  - From a foreign origin, `http://127.0.0.1:8099`: fetch GET and POST, WebSocket, `<img src=/api/frame.jpeg>` and a no-cors `/api/streams` were all refused, and the guard logged each one.
  - curl with `Host: attacker.example:1984` (DNS rebinding) and `http://0.0.0.0:1984` both got 421.
  - Killing either process ends `run.sh` and the other process.
  - `https://example.com` stopped at Chrome's local-network permission request. It was not granted; the tab was closed.
- **Rulings:**
  - Requests with no Origin are refused when their `Sec-Fetch-Site` says another site. Found while probing: `<img>` and no-cors GETs carry no Origin, and go2rtc GETs such as `/api/frame.jpeg?src=exec:` create sources. Browsers without Sec-Fetch-Site are not covered.
  - go2rtc's own page opens when typed or bookmarked, but not from a link on another site. The extension-driven navigation counted as cross-site, so this was checked by unit test only.
  - Chunked request bodies get 411.
- **Final review** (fresh Opus, security focus): "ready with fixes". Fixed, with tests that failed first:
  - Critical: DNS rebinding and `0.0.0.0` reached go2rtc.
  - Important: a refused WebSocket upgrade let a pipelined request through.
  - Important: `run.sh`'s `wait -n` failed on macOS bash 3.2.
- **Deferred minors:**
  - A bad Content-Length or an oversized upstream head gives a traceback instead of 400/502.
  - Request bodies are buffered without a limit, the body and upstream reads have no timeout, and there is no connection cap.
  - `kill -9` of `run.sh` orphans both processes.
- **Accepted risk:** an XSS on an allowed origin gets full go2rtc access, including `exec:`.
