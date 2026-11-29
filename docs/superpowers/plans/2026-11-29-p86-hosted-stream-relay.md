# P86 Hosted Stream Relay Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Public stream URLs play on the hosted hub for every signed-in or demo user through a hosted go2rtc relay VM; home-network URLs keep using a local go2rtc.

**Architecture:** A new e2-micro VM runs Caddy (TLS on `<ip>.sslip.io`) → `guard.py` in a new hosted mode (Firebase token, source and limit checks) → go2rtc (WebRTC on UDP/TCP 8555). The hub's `RtspSource` picks the local or hosted relay per URL at open time and reuses its tested WebSocket-signalled WebRTC path.

**Tech Stack:** Python 3 stdlib + PyJWT/cryptography (hosted mode only), bash + gcloud, Caddy, go2rtc 1.9.15, TypeScript/Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-p86-hosted-stream-relay-design.md`

## Global Constraints

- Project `hearthguard-2026`, zone `us-central1-a`, VM `hearthguard-relay`, static IP `hearthguard-relay-ip`, tag `stream-relay`, firewall `allow-stream-relay` (TCP 80, 443, 8555; UDP 8555). No em dashes in resource names or descriptions.
- Allowed origins in hosted mode: `https://hearthguard-2026.web.app`, `https://hearthguard-2026.firebaseapp.com` only.
- Limits: 1 open relay socket per uid (a new one replaces the old), 20 in total. No daily or session limit.
- Token: Firebase ID token, RS256, `aud` = `hearthguard-2026`, `iss` = `https://securetoken.google.com/hearthguard-2026`, not expired, `sub` non-empty = uid.
- Refusal message: one WebSocket text frame `{"type":"error","value":"hg:<code>"}`, codes `unauthenticated`, `busy`, `private`, `bad-src`, then close.
- Stream name on the relay: `u-<uid>-<n>`, set by the guard; the client's `name` is ignored.
- Allowed `src` schemes: `rtsp`, `rtsps`, `rtmp`, `rtmps`, `http`, `https`. Anything else (including go2rtc prefixes `ffmpeg:`, `exec:`, `echo:`) → `bad-src`.
- Local mode of `guard.py` must stay stdlib-only and behave exactly as today (existing `test_guard.py` passes unchanged).
- No stream URL or token in any log, and never in Firestore.
- Process lines: already in the item's worktree, no new worktree; run `/pick done P86` before `superpowers:finishing-a-development-branch`; ask choices with `AskUserQuestion`.
- Creating cloud resources (Task 5) needs the owner's explicit yes right before it runs.

## Review Focus

- A hostname that resolves to a private address (e.g. `127.0.0.1.nip.io`) must be refused as `private`, not just IP literals. Owner: Task 1.
- A user reloading the page (new socket while the old is still open) must get the stream, not a refusal. Owner: Task 2.
- An expired token after the hub ran for hours: each open fetches a fresh token (`getIdToken()`), so restarts work. Owner: Task 4.
- IPv6 literals and bracketed hosts (`rtsp://[fd00::1]/x`, `[::1]`) are private on both sides. Owner: Tasks 1 and 4.
- Signed-out hub (no current user) must show "Sign in to add stream cameras." and never open a socket. Owner: Task 4.

---

### Task 1: Hosted policy (pure functions)

**Files:**
- Create: `tools/go2rtc/hosted.py`
- Test: `tools/go2rtc/test_hosted.py`

**Interfaces:**
- Produces:
  - `PROJECT = "hearthguard-2026"`, `HOSTED_ORIGINS: set[str]`, `MAX_TOTAL = 20`
  - `class Refused(Exception): code: str` (one of the four codes)
  - `async def check_src(src: str, resolve: Callable[[str], Awaitable[list[str]]]) -> None` raises `Refused("bad-src" | "private")`
  - `def is_blocked_ip(ip: str) -> bool` (private, loopback, link-local, CGNAT `100.64.0.0/10`, multicast, unspecified, reserved, `169.254.169.254`; IPv6 equivalents incl. `fc00::/7`, `fe80::/10`, `::1`, IPv4-mapped)
  - `def verify_token(token: str | None, keys: dict[str, str], now: float) -> str` returns uid, raises `Refused("unauthenticated")`; `keys` maps `kid` → PEM certificate
  - `class KeyCache: async def get(self) -> dict[str, str]` fetches `https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com`, honours `Cache-Control: max-age`; `jwt` imported inside the function so local mode never needs it
  - `class Limits: def admit(self, uid: str, close_old: Callable[[], None]) -> int` returns the connection number `n`, calls the uid's previous `close_old` when one is open, raises `Refused("busy")` when 20 others are open; `def release(self, uid: str, n: int) -> None`

- [ ] **Step 1: Write failing tests** in `test_hosted.py` (`unittest.IsolatedAsyncioTestCase`, a fake `resolve`):
  - `check_src("rtsp://cam.example/x", resolve→["93.184.216.34"])` passes; `"exec:ls"`, `"ffmpeg:rtsp://a/b"`, `"file:///etc/passwd"`, `"rtsp://"` raise `bad-src`.
  - `"rtsp://10.0.0.5/x"`, `"rtsp://[fd00::1]/x"`, `"rtsp://[::1]/"`, `"http://169.254.169.254/"`, `"rtsp://metadata.google.internal/"`, `"rtsp://100.64.1.1/"` raise `private`; `"rtsp://127.0.0.1.nip.io/x"` with resolve→["127.0.0.1"] raises `private`; a host resolving to `["93.184.216.34","10.0.0.1"]` raises `private`; a resolve error raises `bad-src`.
  - `verify_token`: build an RSA key with `cryptography`, a self-signed cert PEM as `keys["k1"]`, sign with `kid="k1"`; valid → returns `sub`; missing token, expired `exp`, wrong `aud`, wrong `iss`, unknown `kid`, empty `sub`, tampered signature → `unauthenticated`.
  - `Limits`: second admit for the same uid calls the first `close_old` and returns a larger `n`; 20 distinct uids admitted then the 21st raises `busy`; after `release` one more is admitted; `release` of a replaced `n` does not free the newer one.
- [ ] **Step 2:** `python3 -m unittest tools/go2rtc/test_hosted.py` → fails (no module).
- [ ] **Step 3:** Implement `hosted.py` per Interfaces. Use `ipaddress` for ranges (`ip.is_private or is_loopback or is_link_local or is_multicast or is_unspecified or is_reserved`, plus CGNAT and IPv4-mapped unwrapping). `verify_token` uses `jwt.decode(token, key, algorithms=["RS256"], audience=PROJECT, issuer=...)` with the cert's public key.
- [ ] **Step 4:** Tests pass.
- [ ] **Step 5:** Commit `feat(go2rtc): hosted relay policy (P86)`.

### Task 2: Guard hosted mode

**Files:**
- Modify: `tools/go2rtc/guard.py`
- Test: `tools/go2rtc/test_guard.py` (new `HostedGuardTest` class; existing tests untouched)

**Interfaces:**
- Consumes: Task 1's `check_src`, `verify_token`, `KeyCache`, `Limits`, `Refused`, `HOSTED_ORIGINS`.
- Produces: `Guard(up_host, up_port, allowed, hosted: HostedPolicy | None = None)` where `HostedPolicy` is a dataclass `(verify: Callable[[str|None], Awaitable[str]], resolve, limits: Limits, public_host: str)`; `main()` switches to hosted mode when env `GUARD_HOSTED=1`, reading `GUARD_PUBLIC_HOST` (the sslip name); `def ws_error_frame(code: str) -> bytes`; `def ws_accept(key: str) -> str`.

- [ ] **Step 1: Write failing tests** with `FakeUpstream` and a fake `verify` (`"good"` → `"uid1"`, `"good2"` → `"uid2"`, else `Refused("unauthenticated")`):
  - hosted: `Host` must equal `public_host`; origin missing or not in `HOSTED_ORIGINS` → 403; any path other than `GET /api/ws` (e.g. `/api/streams`, `POST /api/webrtc`) → 404, upstream never contacted.
  - missing/bad token → client gets `101` with a valid `Sec-WebSocket-Accept` and then the frame `{"type":"error","value":"hg:unauthenticated"}`; upstream never contacted. Same for a `private` src and `bad-src`.
  - good token: upstream head line is `GET /api/ws?src=<same src>&name=u-uid1-1 HTTP/1.1`, contains no `token=`, and the client's `name` is gone.
  - a second socket for uid1 closes the first client connection and gets `name=u-uid1-2`.
  - on close of a socket, upstream receives `DELETE /api/streams?src=u-uid1-1`.
  - nothing printed to stderr contains the src or the token (capture `sys.stderr`).
- [ ] **Step 2:** `python3 -m unittest tools/go2rtc/test_guard.py` → new tests fail, old pass.
- [ ] **Step 3:** Implement: in `_handle`, when `self.hosted`, check host, origin, method/path, parse query (`urllib.parse`), `await verify(token)`, `await check_src(src, resolve)`, `limits.admit(uid, close_old)` where `close_old` closes this client's writer; on `Refused` write `101` handshake + `ws_error_frame(code)` + close frame. Rebuild the request line with only `src` and `name`. Pipe as today; in `finally`, `limits.release` and send the upstream `DELETE`. Refusal logs print only the code. `ws_error_frame`: FIN+text opcode `0x81`, unmasked, length ≤125 / 126 form.
- [ ] **Step 4:** All guard tests pass (old and new).
- [ ] **Step 5:** Commit `feat(go2rtc): guard hosted mode for the stream relay (P86)`.

### Task 3: Relay VM tooling

**Files:**
- Create: `tools/stream-relay/deploy.sh`, `tools/stream-relay/startup.sh`, `tools/stream-relay/go2rtc.relay.yaml`, `tools/stream-relay/selftest.sh`, `tools/stream-relay/README.md`

**Interfaces:**
- Consumes: `tools/go2rtc/guard.py`, `tools/go2rtc/hosted.py` (copied to the VM via instance metadata, as `tools/turn/deploy.sh` ships its files), go2rtc version and linux_amd64 sha256 from `tools/go2rtc/run.sh`.
- Produces: `deploy.sh` prints `RELAY_URL=https://<a-b-c-d>.sslip.io`; `selftest.sh <relay url>` exits 0 with `PASS`.

- [ ] **Step 1:** `deploy.sh`, modelled on `tools/turn/deploy.sh` (idempotent `g()` wrapper, `--quiet`): reserve `hearthguard-relay-ip`; create/update `allow-stream-relay`; create `hearthguard-relay` (e2-micro, debian-12, tag `stream-relay`, metadata `startup-script` from `startup.sh`, plus `guard-py`, `hosted-py`, `go2rtc-yaml` from files, and `public-ip`); on an existing VM update metadata and print the reset command; print `RELAY_URL`.
- [ ] **Step 2:** `startup.sh` (root, idempotent): apt `python3-jwt python3-cryptography caddy iptables unattended-upgrades`; download go2rtc with the pinned sha256; create system users `go2rtc` and `hgguard`; write files from metadata; set `webrtc.candidates: [<public-ip>:8555]`; iptables `OUTPUT -m owner --uid-owner go2rtc -m conntrack --ctstate NEW -d <range> -j REJECT` for 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 100.64.0.0/10, 169.254.0.0/16, 127.0.0.0/8, 0.0.0.0/8, 224.0.0.0/4 and the VM's own public IP (replies on go2rtc's own loopback API are ESTABLISHED, so unaffected), and ip6tables for ::1, fc00::/7, fe80::/10; persist with `iptables-persistent` or reapply in `startup.sh` on every boot; systemd units `go2rtc.service` (User=go2rtc, `-config /etc/go2rtc/relay.yaml`) and `hg-guard.service` (User=hgguard, `GUARD_HOSTED=1 GUARD_PUBLIC_HOST=<sslip> python3 -I /opt/hg/guard.py --listen 127.0.0.1:1984`); Caddyfile `<sslip> { reverse_proxy 127.0.0.1:1984 }` with no `log` directive.
- [ ] **Step 3:** `go2rtc.relay.yaml`: `api.listen: "127.0.0.1:11984"`, `rtsp.listen: ""`, `rtmp.listen: ""`, `webrtc.listen: ":8555"`, `log.level: warn`, no `streams`.
- [ ] **Step 4:** `selftest.sh <url>` with curl: a WebSocket upgrade with no token gets `101` and a body containing `hg:unauthenticated`; `/api/streams` gets 404; a wrong Origin gets 403. Prints `PASS` or `FAIL (<n>)`.
- [ ] **Step 5:** README: what, safety (guard checks, egress block, no logs), cost (about $0.11/h per stream, 20 max, about $53/day worst case), deploy, selftest, stop/delete commands.
- [ ] **Step 6:** `bash -n` on each script and `shellcheck` if installed → clean. Commit `feat(stream-relay): VM tooling for the hosted relay (P86)`.

### Task 4: Hub routing and messages

**Files:**
- Modify: `web/src/sources/streamUrl.ts`, `web/src/sources/rtsp.ts`
- Create: `web/src/sources/hostedRelay.ts`
- Test: `web/src/sources/streamUrl.test.ts`, `web/src/sources/rtsp.test.ts`

**Interfaces:**
- Produces:
  - `streamUrl.ts`: `export function isPrivateStreamHost(url: string): boolean` (IPv4 private/loopback/link-local/CGNAT, IPv6 `::1`, `fc00::/7`, `fe80::/10`, `localhost`, `*.local`, `*.lan`, `*.home.arpa`, single-label names)
  - `hostedRelay.ts`: `export const STREAM_RELAY_URL: string` (= `import.meta.env.VITE_STREAM_RELAY_URL` trimmed, else the production constant filled in Task 5, else `""` in DEV); `export async function currentIdToken(): Promise<string | null>` (imports `../firebase/app` `auth`; `auth.currentUser ? getIdToken() : null`)
  - `rtsp.ts`: `RtspDeps` gains `relayUrl?: string` and `idToken?: () => Promise<string | null>`; when absent at open time, they come from `await import("./hostedRelay")`. `wsUrl(base, src, name, token?)` appends `&token=` only when given.
  - `export const RELAY_MESSAGES: Record<"home" | "signin" | "busy" | "unreachable" | "noanswer", string>` with the spec §4.3 copy exactly:
    - home: "This camera is only reachable inside your home network, so the website can't open it. Use a phone as a camera instead."
    - signin: "Sign in to add stream cameras."
    - busy: "The stream relay is busy right now. Try again in a few minutes."
    - unreachable: "Couldn't reach the stream relay. Try again in a minute."
    - noanswer: "The camera didn't answer at this URL. Check it and try again."
- [ ] **Step 1: Write failing tests:**
  - `isPrivateStreamHost`: true for `rtsp://192.168.1.50/s`, `rtsp://10.1.2.3`, `rtsp://172.20.0.1`, `rtsp://127.0.0.1:8554/x`, `rtsp://[::1]/`, `rtsp://[fd00::1]/`, `rtsp://cam.local/`, `rtsp://nvr/`, `rtsp://100.64.0.1/`; false for `rtsp://rtsp.rtsplink.com/live/people`, `rtsp://8.8.8.8/`, `rtsp://172.32.0.1/`.
  - RtspSource with a `streamUrl` binding: private URL + `relayUrl` set → socket to the binding's `go2rtcUrl`, no token; public URL + `relayUrl="https://relay.example"` + `idToken→"T"` → socket URL `wss://relay.example/api/ws?src=<enc>&name=hg-<id>&token=T`; public URL + `relayUrl=""` → local; `go2rtcStream` binding → local HTTP as today.
  - public URL, `idToken→null` → error "Sign in to add stream cameras.", no socket created.
  - hosted socket answering `{"type":"error","value":"hg:busy"}` → busy message; `hg:private` → home message; `hg:unauthenticated` → signin message; hosted socket error/close before answer → unreachable message; hosted socket open but no answer → noanswer message.
  - private URL with the local socket refused → home message (not the run.sh hint). A `go2rtcStream` binding with go2rtc down still gives the existing `GO2RTC_HINT` message.
- [ ] **Step 2:** `cd web && npx vitest run src/sources/streamUrl.test.ts src/sources/rtsp.test.ts` → new tests fail.
- [ ] **Step 3:** Implement. `createRtspSource` keeps its signature; `RtspSource.open()` decides the route when `relayName` is set (stream-URL bindings). Map `hg:<code>` in the socket's `error` handler before the generic `go2rtc: …` text.
- [ ] **Step 4:** Tests pass; then the full web suite `cd web && npx vitest run` and `npx tsc --noEmit -p .` pass.
- [ ] **Step 5:** Commit `feat(sources): stream URLs pick the hosted or local relay (P86)`.

### Task 5: Deploy and verify (owner approval first)

**Files:**
- Modify: `web/src/sources/hostedRelay.ts` (production relay URL constant), `docs/firebase.md` or `tools/stream-relay/README.md` (record the live URL)

- [ ] **Step 1:** Ask the owner (AskUserQuestion, approval): create `hearthguard-relay` VM, static IP and firewall in `hearthguard-2026`; bills from creation. Stop here on "Not yet".
- [ ] **Step 2:** `tools/stream-relay/deploy.sh` → prints `RELAY_URL`. Wait for first boot, then `gcloud compute ssh hearthguard-relay --zone us-central1-a --project hearthguard-2026 --command 'systemctl is-active go2rtc hg-guard caddy'` → three `active`.
- [ ] **Step 3:** `tools/stream-relay/selftest.sh <RELAY_URL>` → `PASS`.
- [ ] **Step 4:** Put `RELAY_URL` in `hostedRelay.ts`, rerun web tests, commit `feat(sources): point the hub at the hosted relay (P86)`.
- [ ] **Step 5:** Build and deploy Hosting from this branch (`hosted:firebase` is held by this item): `cd web && npm run build` then `npx -y firebase-tools@latest deploy --only hosting --project hearthguard-2026`.
- [ ] **Step 6:** In a fresh Chrome tab on `https://hearthguard-2026.web.app/hub` with local go2rtc stopped: add Stream URL `rtsp://rtsp.rtsplink.com/live/people` → live video; a `rtsp://192.168.1.50/stream1` source → the home message; with `tools/go2rtc/run.sh` + `publish.sh` running, `rtsp://127.0.0.1:8554/fakecam_feed` plays. Check `gcloud compute ssh … 'journalctl -u hg-guard -u go2rtc --since -10min'` shows no stream URL or token. Record results in the item Log.
