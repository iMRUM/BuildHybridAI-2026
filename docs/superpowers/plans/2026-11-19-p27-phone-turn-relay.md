# P27 TURN relay and ICE-failure hint Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Pixel on home Wi-Fi streams to the hub through a self-hosted coturn relay on GCE with short-lived per-user credentials, and the node screen says "Can't reach the hub" when no path works.

**Architecture:** coturn (TURN REST mode, `use-auth-secret`) on an e2-micro VM, its shared secret in Secret Manager. A Firebase callable `getIceServers` signs 24 h credentials (HMAC-SHA1). The web app's phone and hub fetch ICE servers via an injected `iceServers()` dep before each peer and before each ICE restart (`setConfiguration`). `NodeSession` gains a sticky `cant-connect` state.

**Tech Stack:** TypeScript, Vite + React, Vitest, Firebase Functions v2 (Node 22), gcloud, coturn (Debian 12 package).

**Spec:** `docs/superpowers/specs/2026-11-19-p27-phone-turn-relay-design.md`

**Chain instructions:** already in the item's worktree `.worktrees/P27` (do not create another). When execution reaches `superpowers:finishing-a-development-branch`, run `/pick done P27` first.

## Global Constraints

- Firebase project `hearthguard-2026`, region `us-central1`; CLI: `npx -y firebase-tools@latest <cmd> --project hearthguard-2026`.
- No TURN secret in the repo or `web/dist`. Credentials: username `<expiry>:<uid>`, credential `base64(HMAC-SHA1(secret, username))`, expiry = now + 24 h (86400 s).
- Callable: `onCall({ region: "us-central1", enforceAppCheck: true, secrets: [TURN_SECRET] })`; non-anonymous signed-in users only.
- `iceTransportPolicy` stays `"all"` (never `"relay"`).
- Client fetch: `VITE_ICE_SERVERS` override first; else callable with 5 s timeout, cached until 5 min before `expiresAt`; else `DEFAULT_ICE_SERVERS`.
- Relay ports: 3478 UDP+TCP, relay range UDP 49152–49252. Deny peers in private/loopback/link-local/CGNAT ranges and `169.254.169.254`.
- Node copy (exact): heading/status "Can't reach the hub", detail "The hub answered, but no network path between this phone and the hub works. Try: make sure both have internet, switch this phone between Wi-Fi and mobile data, and keep the hub tab open. Still trying…"
- English UI. Any step that creates billable GCP resources or deploys to the shared project stops for the owner's yes.

## Review Focus

- Callable slow/failing/offline: phone and hub must still create a peer within 5 s with STUN fallback — test in Task 2 (`times out to fallback`).
- Cache expiry boundary: a cached result within 5 min of `expiresAt` must refetch — test in Task 2.
- ICE restart after credentials were fetched long ago: restart must call `setConfiguration` with freshly fetched servers on phone and hub — tests in Tasks 3 and 4.
- `cant-connect` must not be overwritten by `reconnecting` during freshSession/iceRestart/scheduleRetry, and must clear on `live`, on `hub-not-answering`, and on stop/start — tests in Task 3.
- `failed` before the hub's answer was applied (no answer yet) must NOT show `cant-connect` — test in Task 3.

---

### Task 1: `getIceServers` callable and credential helper

**Files:**
- Create: `functions/src/turn.ts`, `functions/src/turn.test.ts`, `functions/.env.hearthguard-2026` (placeholder `TURN_HOST=`; real IP filled in Task 6)
- Modify: `functions/src/index.ts` (export `getIceServers`), `.gitignore` (add `!functions/.env.hearthguard-2026` after `.env.*`)

**Interfaces:**
- Produces: `turnCredentials(secret: string, uid: string, nowSec: number, ttlSec: number): { username: string; credential: string; expiresAt: number }` (expiresAt in ms); `iceServersFor(caller: Caller | null, cfg: { secret: string; host: string }, nowSec: number): { iceServers: RTCIceServerLike[]; expiresAt: number }` throwing `HttpsError("unauthenticated")` for null and `HttpsError("permission-denied")` for anonymous; with empty secret or host returns STUN only and `expiresAt = (nowSec + 3600) * 1000`. Callable `getIceServers` returns that object. `Caller` from `members.ts`.
- `RTCIceServerLike = { urls: string | string[]; username?: string; credential?: string }`, defined in `turn.ts`.

- [ ] **Step 1: Write failing tests** in `functions/src/turn.test.ts`:
  - `turnCredentials("test-secret", "uid-123", 1764000000 - 86400, 86400)` → `username === "1764000000:uid-123"`, `credential === "kY33MdC6qkTUQhAgu7YWX6z6xmk="` (vector from `openssl dgst -sha1 -hmac`), `expiresAt === 1764000000000`.
  - `iceServersFor(null, …)` rejects with code `unauthenticated`; anonymous caller → `permission-denied`.
  - user caller, `{secret:"s", host:"203.0.113.7"}`: `iceServers[0]` equals `{ urls: "stun:stun.l.google.com:19302" }`; `iceServers[1].urls` equals `["turn:203.0.113.7:3478?transport=udp","turn:203.0.113.7:3478?transport=tcp"]`; username ends with `:u1`.
  - empty secret → only the STUN entry.
- [ ] **Step 2:** `npm --prefix functions test -- turn` → FAIL (module missing).
- [ ] **Step 3:** Implement `turn.ts` with `node:crypto` `createHmac("sha1", secret).update(username).digest("base64")`. In `index.ts`: `const TURN_SECRET = defineSecret("turn-shared-secret"); const TURN_HOST = defineString("TURN_HOST", { default: "" });` and `export const getIceServers = onCall({ region: "us-central1", enforceAppCheck: true, secrets: [TURN_SECRET] }, (req) => iceServersFor(callerOf(req), { secret: TURN_SECRET.value(), host: TURN_HOST.value() }, Math.floor(Date.now() / 1000)))`. Emulator with no secret set must not crash: wrap `TURN_SECRET.value()` in try/catch → `""`.
- [ ] **Step 4:** `npm --prefix functions test` and `npm --prefix functions run build` → all pass, build clean.
- [ ] **Step 5:** Commit `feat(p27): getIceServers callable with short-lived TURN credentials`.

### Task 2: Client ICE-server source (`iceServers.ts`)

**Files:**
- Create: `web/src/sources/webrtc/iceServers.ts`, `web/src/sources/webrtc/cloudIceServers.ts`
- Modify: `web/src/sources/webrtc/iceServers.test.ts` (extend), `web/src/sources/webrtc/signaling.ts` (remove `ICE_SERVERS` const; keep `DEFAULT_ICE_SERVERS`, `parseIceServers`), `web/src/sources/webrtc/index.ts` (export the new API)

**Interfaces:**
- Produces: `type IceServersFn = () => Promise<RTCIceServer[]>`; `type IceFetch = () => Promise<{ iceServers: RTCIceServer[]; expiresAt: number }>`; `makeIceServers(o: { override?: string; fetch?: IceFetch; now?: () => number; timeoutMs?: number /* 5000 */; marginMs?: number /* 300000 */ }): IceServersFn`; `defaultIceServers: IceServersFn` (= `makeIceServers({ override: import.meta.env.VITE_ICE_SERVERS })`, no fetch → override or STUN). In `cloudIceServers.ts` (the only file importing `../../firebase/app`): `cloudIceServers: IceServersFn` = `makeIceServers({ override: import.meta.env.VITE_ICE_SERVERS, fetch: httpsCallable(functions, "getIceServers") data })`.
- Behaviour: a valid override (non-empty `VITE_ICE_SERVERS` that `parseIceServers` accepts, i.e. not equal to fallback for non-empty input) wins and fetch is never called. Otherwise fetch result cached while `now() < expiresAt - marginMs`; concurrent calls share one in-flight fetch; error or timeout → `DEFAULT_ICE_SERVERS` (not cached; `console.debug` once).

- [ ] **Step 1: Write failing tests** (fake timers, stub fetch):
  - `override wins`: override `'[{"urls":"turn:x"}]'` → `[{urls:"turn:x"}]`, fetch called 0 times.
  - `fetches and caches`: two calls → fetch called once, both return fetched list.
  - `refetches near expiry`: expiresAt = now+10 min; advance `now` by 5 min + 1 ms → second fetch.
  - `times out to fallback`: fetch never resolves; advance 5000 ms → resolves `DEFAULT_ICE_SERVERS`; a later call fetches again.
  - `error falls back`: fetch rejects → `DEFAULT_ICE_SERVERS`.
- [ ] **Step 2:** `npm --prefix web test -- iceServers` → FAIL.
- [ ] **Step 3:** Implement. Leave `ICE_SERVERS` users compiling for now by updating them in Tasks 3–4 (if the build breaks between tasks, keep a temporary `ICE_SERVERS` export until Task 4 and delete it there).
- [ ] **Step 4:** `npm --prefix web test -- iceServers` → PASS.
- [ ] **Step 5:** Commit `feat(p27): client ICE servers from callable with cache and fallback`.

### Task 3: Phone side — ICE servers per peer/restart and sticky `cant-connect`

**Files:**
- Modify: `web/src/sources/webrtc/nodeSession.ts`, `web/src/sources/webrtc/nodeSession.test.ts`, `web/src/sources/webrtc/fakePeer.test-util.ts` (add `setConfiguration(c)` recording into `configs: RTCConfiguration[]`, `getConfiguration()` returning the latest)

**Interfaces:**
- Consumes: `IceServersFn`, `defaultIceServers` (Task 2).
- Produces: `NodeState` adds `"cant-connect"`; `NodeDeps.iceServers?: IceServersFn` (default `defaultIceServers`).

Behaviour:
- `openSession`: `const iceServers = await this.iceServers()` then gen check (throw `Superseded` if stale) before `createPeer({ iceServers })`.
- `iceRestart`: before `createOffer({ iceRestart: true })`, `peer.pc.setConfiguration({ ...peer.pc.getConfiguration(), iceServers: await this.iceServers() })`; gen/peer check after the await.
- Per-attempt flag `attemptConnected` (reset in `openSession` and `iceRestart`, set on `connected`). On `failed`: if `peer.appliedRestart === this.restart` (the hub's answer for this attempt is applied) and `!attemptConnected`, set `this.cantConnect = true` and show `cant-connect`.
- While `cantConnect`, every place that would show `reconnecting` (`freshSession`, `iceRestart`, `scheduleRetry`, the `waitingLabel` return in `applyAnswer`) shows `cant-connect` instead (`scheduleRetry` still passes its error text). Cleared (false) on `live`, when the answer timer sets `hub-not-answering`, and in `run()`/`stop()`.

- [ ] **Step 1: Write failing tests** in `nodeSession.test.ts` (reuse the file's harness with `FakePeer`/fake signaling and fake timers):
  - `fetches ICE servers for each new peer`: deps `iceServers` stub returning `[{urls:"turn:a"}]` → first FakePeer `config.iceServers` equals that.
  - `refreshes ICE servers before an ICE restart`: live, stub now returns `[{urls:"turn:b"}]`, set `failed` → peer `configs.at(-1).iceServers` equals `[{urls:"turn:b"}]`, and it precedes the restart offer.
  - `failed after answer, never connected -> cant-connect`: start, hub answers, set `failed` → state `cant-connect`.
  - `cant-connect survives recovery steps`: from cant-connect, advance 10 s (fallback → fresh session) → still `cant-connect`, not `reconnecting`.
  - `cant-connect clears on live`: next peer `connected` → `live`.
  - `failed without an answer is not cant-connect`: start, no answer, set `failed` → `reconnecting`.
  - `live then restart that never connects -> cant-connect`: live, `failed` → restart offer, hub answers restart 1, `failed` again → `cant-connect`.
  - `hub-not-answering replaces cant-connect`: from cant-connect, no answer for 15 s → `hub-not-answering`.
- [ ] **Step 2:** `npm --prefix web test -- nodeSession` → new tests FAIL.
- [ ] **Step 3:** Implement as described.
- [ ] **Step 4:** `npm --prefix web test -- nodeSession` → all PASS (old ones included).
- [ ] **Step 5:** Commit `feat(p27): phone fetches ICE servers per attempt; cant-connect state`.

### Task 4: Hub side — ICE servers per peer and per restart answer

**Files:**
- Modify: `web/src/sources/webrtc/webrtcSource.ts`, `web/src/sources/webrtc/webrtcSource.test.ts`, `web/src/ui/hub/phoneSources.ts` (pass `iceServers: cloudIceServers` by default, overridable via `Opts.iceServers`), `web/src/sources/webrtc/signaling.ts` (drop any temporary `ICE_SERVERS`)

**Interfaces:**
- Consumes: `IceServersFn`, `defaultIceServers`, `cloudIceServers` (Task 2).
- Produces: `WebRtcDeps.iceServers?: IceServersFn` (default `defaultIceServers`).

Behaviour: `newPeer` becomes async or the new-session path awaits `iceServers()` first, then re-checks the doc is still current (same `sessionId`, no peer created meanwhile) before `createPeer({ iceServers })`. In `answer()` for `doc.restart > 0` on an existing peer: `pc.setConfiguration({ ...pc.getConfiguration(), iceServers: await this.deps.iceServers() })` before `setRemoteDescription`; bail if `this.peer !== peer` after the await.

- [ ] **Step 1: Write failing tests:**
  - `uses fetched ICE servers for a new peer`: stub `[{urls:"turn:h"}]` → hub FakePeer `config.iceServers` equals it.
  - `refreshes ICE servers before answering a restart`: live, stub now `[{urls:"turn:h2"}]`, doc restart 1 → `configs.at(-1).iceServers` equals that, set before the restart answer is written.
  - `a session replaced while fetching gets no stale peer`: iceServers stub pending; doc switches to sessionId B; resolve → only one peer, for B.
- [ ] **Step 2:** `npm --prefix web test -- webrtcSource` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm --prefix web test` (whole suite) and `npm --prefix web run build` → pass, clean; `grep -rn "ICE_SERVERS\b" web/src` → only `DEFAULT_ICE_SERVERS`.
- [ ] **Step 5:** Commit `feat(p27): hub fetches ICE servers per peer and restart`.

### Task 5: Node screen copy and wiring

**Files:**
- Modify: `web/src/ui/node/NodeScreen.tsx`, `web/src/ui/node/NodeScreen.test.tsx`

**Interfaces:**
- Consumes: `NodeState` `"cant-connect"` (Task 3), `cloudIceServers` (Task 2).

Behaviour: the default `NodeSession` gets `iceServers: cloudIceServers`. `STATUS["cant-connect"] = "Can't reach the hub"`; add `"cant-connect"` to `RUNNING` (Stop stays available). When the state is `cant-connect`, render under the status `<p className="small">` with the detail copy from Global Constraints.

- [ ] **Step 1: Write failing test** `shows the can't-connect hint`: with a fake session emitting `cant-connect` → `getByRole("status")` has text `Can't reach the hub`, the detail text is present, and the Stop button is shown.
- [ ] **Step 2:** `npm --prefix web test -- NodeScreen` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm --prefix web test -- NodeScreen` → PASS.
- [ ] **Step 5:** Commit `feat(p27): node screen explains when it can't reach the hub`.

### Task 6: Relay tooling (`tools/turn/`) and docs

**Files:**
- Create: `tools/turn/deploy.sh`, `tools/turn/startup.sh`, `tools/turn/turnserver.conf.tmpl`, `tools/turn/README.md`
- Modify: `web/src/sources/webrtc/README.md` (new section "TURN relay (P27)": where servers come from, `cant-connect`, privacy line "the relay forwards DTLS-SRTP ciphertext; it cannot see or hear the stream"), `docs/firebase.md` (Services row: Compute Engine VM `hearthguard-turn`, secret `turn-shared-secret`, callable `getIceServers`)

**Interfaces:**
- Produces: VM `hearthguard-turn` (zone `us-central1-a`, e2-micro, debian-12, tag `turn`), static IP `hearthguard-turn-ip`, firewall `allow-turn`, secret `turn-shared-secret`, service account `turn-relay@hearthguard-2026.iam.gserviceaccount.com` with `roles/secretmanager.secretAccessor` on that secret only.

Content decisions:
- `deploy.sh`: `set -euo pipefail`; `PROJECT=hearthguard-2026`; each resource created only if `describe` fails; secret value from `openssl rand -base64 32` piped to `gcloud secrets create --data-file=-` (never echoed); VM `--metadata-from-file startup-script=startup.sh,turn-conf=turnserver.conf.tmpl`; ends by printing the IP and the line to put in `functions/.env.hearthguard-2026`.
- `startup.sh`: install `coturn` if missing; read secret (`gcloud secrets versions access latest --secret turn-shared-secret`), external IP and internal IP from the metadata server; render template (`envsubst`-style placeholders `${TURN_SECRET}`, `${EXTERNAL_IP}`, `${INTERNAL_IP}`) to `/etc/turnserver.conf` mode 600 owner `turnserver`; enable `TURNSERVER_ENABLED=1`; `systemctl restart coturn`.
- Template: spec §1 options; `denied-peer-ip` for `0.0.0.0-0.255.255.255`, `10.0.0.0-10.255.255.255`, `100.64.0.0-100.127.255.255`, `127.0.0.0-127.255.255.255`, `169.254.0.0-169.254.255.255`, `172.16.0.0-172.31.255.255`, `192.168.0.0-192.168.255.255`, `::1`, `fc00::-fdff:ffff:ffff:ffff:ffff:ffff:ffff:ffff`, `fe80::-febf:ffff:ffff:ffff:ffff:ffff:ffff:ffff`; `user-quota=4`, `total-quota=40`, `max-bps=3000000`.
- README: deploy, rotate secret (new version + VM reset), stop/delete, cost table from the spec, "delete after 2026-12-16".

- [ ] **Step 1:** Write the files; `bash -n tools/turn/*.sh` and `shellcheck tools/turn/*.sh` (if installed) → clean.
- [ ] **Step 2: STOP for the owner's yes**, then run `tools/turn/deploy.sh`. Expected: IP printed. SSH check: `gcloud compute ssh hearthguard-turn --zone us-central1-a --command 'systemctl is-active coturn'` → `active`.
- [ ] **Step 3:** Put the IP in `functions/.env.hearthguard-2026` (`TURN_HOST=<ip>`). Local smoke test of credentials against the relay: generate creds with `turnCredentials` via a node one-liner reading the secret from `gcloud secrets versions access` into an env var (never printed), run `turnutils_uclient -y -u <user> -w <cred> <ip>` (docker `coturn/coturn:4.6.3`) → allocation succeeds. A wrong password → 401.
- [ ] **Step 4:** Commit `feat(p27): coturn relay tooling on GCE and docs` (no secret in the diff: `git diff --cached | grep -i secret` shows only names).

### Task 7: Deploy and verify on the Pixel

- [ ] **Step 1: STOP for the owner's yes**, then `npx -y firebase-tools@latest deploy --only functions:getIceServers,hosting --project hearthguard-2026`.
- [ ] **Step 2:** Leak check: `grep -rn "$(gcloud secrets versions access latest --secret turn-shared-secret)" . web/dist` (run with output suppressed except match count) → 0; `grep -rn "credential" web/dist/assets` → no literal credential values.
- [ ] **Step 3 (owner + agent):** Pixel on home Wi-Fi, hosted app, no USB/flags, ufw default: pair, Start → tile live, Ping works. `chrome://webrtc-internals` on the hub: selected pair is `relay`.
- [ ] **Step 4:** Second Chrome profile on the laptop as node → selected pair `host` (relay not used).
- [ ] **Step 5:** Hint: stop coturn (`gcloud compute ssh … 'sudo systemctl stop coturn'`), Start on Pixel → "Can't reach the hub" within ~20 s of the answer; start coturn → Live without a click. Mid-stream stop → hint after the restart fails (~30 s).
- [ ] **Step 6:** 30 min relayed stream; record VM egress and the static IP SKU cost in the item Log.
- [ ] **Step 7:** Full suites: `npm --prefix web test`, `npm --prefix web run build`, `npm --prefix functions test`, `npm --prefix functions run build` → all pass. Then `/pick done P27`.
