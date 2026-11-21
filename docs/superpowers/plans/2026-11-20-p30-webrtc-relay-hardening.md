# P30 WebRTC relay hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close P27's deferred review minors 1–4 (client ICE credentials and session guards) and 7–8 (relay scripts), each fix with a test that failed first.

**Architecture:** `makeIceServers` gains stale-while-revalidate and a 60 s negative cache. `NodeSession.iceRestart` and `WebRtcSource.answerFresh`/`answer` get guards around their credential await. The `tools/turn` scripts become retrying, leak-free, fail-loud and reconciling.

**Tech Stack:** TypeScript and Vitest (fake timers) in `web/`; bash, shellcheck and gcloud in `tools/turn/`.

**Spec:** `docs/superpowers/specs/2026-11-20-p30-webrtc-relay-hardening-design.md`

## Global Constraints

- You are already in this item's worktree (`.worktrees/P30`). Do not create another worktree.
- When the work reaches `superpowers:finishing-a-development-branch`, run `/pick done P30` first.
- Do not touch `web/src/ui/**` or `functions/**`. Items 5 and 6 are deferred.
- No secret is ever printed, logged or passed as a process argument in `tools/turn`.
- Starting the VM, `deploy.sh` and `gcloud` calls are billable or shared: ask the owner before running any of them.
- Test command: `cd web && npm test`. Typecheck: `cd web && npx tsc --noEmit -p .` (or `npm run build`).

## Review Focus

1. A fetch that fails while the cache is stale but still valid must keep returning the stale servers, never STUN only (TURN would be lost mid-demo). Test in Task 1.
2. A successful fetch after the negative window clears it, and the next failure warns again. Test in Task 1.
3. The cache is fully expired during the negative window: return `DEFAULT_ICE_SERVERS` immediately, with no 10 s wait. Test in Task 1.
4. A restart abandoned because the peer went live must leave no answer timer behind (no later `hub-not-answering`). Test in Task 2.
5. The hub's restart branch with a rejecting `iceServers` must still answer the restart. Test in Task 2.

---

### Task 1: `makeIceServers` stale-while-revalidate and negative cache (items 1, 4)

**Files:**
- Modify: `web/src/sources/webrtc/iceServers.ts`
- Test: `web/src/sources/webrtc/iceServers.test.ts`

**Interfaces:**
- Produces: `makeIceServers(o: { override?; fetch?; now?; timeoutMs?; marginMs?; failRetryMs?: number })`. The new `failRetryMs` defaults to `60_000`. `IceServersFn` and `IceFetch` are unchanged. The function never rejects.

- [ ] **Step 1: Write the failing tests** (in `describe("makeIceServers")`, using `now: () => t` and controllable fetches):
  - `"returns stale-but-valid servers at once and refreshes in the background"`: fetch 1 → `{iceServers: A, expiresAt: 600_000}`. At `t = 300_001`, `get()` resolves to `A` while fetch 2 is still pending (`new Promise` you hold). `fetch` has been called 2 times. Resolve fetch 2 with `B` (expiresAt 2_000_000), then `await get()` gives `B` and `fetch` is still called 2 times.
  - `"a failed background refresh keeps the stale servers"`: as above, but fetch 2 rejects. `get()` gives `A` until `t ≥ 600_000`.
  - `"does not retry the callable within 60 s of a failure"`: fetch rejects. `get()` gives `DEFAULT_ICE_SERVERS` and is called once. At `t = 59_999`, `get()` gives `DEFAULT_ICE_SERVERS` and is still called once. At `t = 60_000`, `get()` → called 2 times.
  - `"expired cache during the failure window returns STUN without waiting"`: fetch 1 OK with expiresAt 100_000. At `t = 100_000`, fetch 2 rejects (STUN). At `t = 100_001`, `get()` resolves without calling fetch (3rd call count stays 2) and gives `DEFAULT_ICE_SERVERS`.
  - `"warns once per failure window"`: `vi.spyOn(console, "warn")`; fetch always rejects. `get()` at t=0, t=10 (no fetch), t=60_000 (fetch) → `warn` called exactly 2 times; `console.debug` 0 times.
  - Update the existing `"times out ... then tries again"` test: after the timeout, `get()` within 60 s does not call fetch again. After `advanceTimersByTimeAsync(60_000)` it does (pass `now: () => Date.now()` with fake timers).
- [ ] **Step 2: Run** `cd web && npx vitest run src/sources/webrtc/iceServers.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** in `makeIceServers`:
  - State: `cached`, `inflight`, `failedAt: number | null`.
  - `get()`:
    - fresh → cached.
    - within `failRetryMs` of `failedAt` → `cached && now < cached.expiresAt ? cached.iceServers : DEFAULT_ICE_SERVERS`.
    - stale but valid → start `inflight` if none, return cached.
    - else → await `inflight` (start it if none).
  - `load()`:
    - on success: set `cached` and `failedAt = null`.
    - on failure: `failedAt = now()` and `console.warn("webrtc: no relay credentials, …", err)`. Return `cached` if it is still valid, else `DEFAULT_ICE_SERVERS`.
  - Update the header comment.
- [ ] **Step 4: Run** the same file, then `cd web && npm test`. Expected: all PASS.
- [ ] **Step 5: Commit** `fix(p30): ICE credentials stale-while-revalidate and 60 s negative cache`

### Task 2: Session guards around the credential await (items 2, 3)

**Files:**
- Modify: `web/src/sources/webrtc/nodeSession.ts` (`iceRestart`, around lines 517–521)
- Modify: `web/src/sources/webrtc/webrtcSource.ts` (`answerFresh` lines 169–179, `answer` lines 189–194)
- Test: `web/src/sources/webrtc/nodeSession.test.ts`, `web/src/sources/webrtc/webrtcSource.test.ts`

**Interfaces:**
- Consumes: `IceServersFn` (may reject when injected). `DEFAULT_ICE_SERVERS` from `./signaling`.

- [ ] **Step 1: Write the failing tests:**
  - In `nodeSession.test.ts`, new `describe("NodeSession ICE restart vs. recovery (P30)")`, test `"a peer that reconnects during the credential fetch is not restarted"`:
    - `iceServers` is a stub that resolves at once on the first call and returns a held promise on later calls.
    - `start`, then `goLive`. Spy `createOffer` and `spies.restartSession`.
    - `node().setConnectionState("failed")` (restart begins, fetch held), `flush`, then `node().setConnectionState("connected")`. Resolve the held promise, `flush`.
    - Expect `createOffer` not called with `{ iceRestart: true }`, `restartSession` not called, and `session.state()` is `"live"`.
    - Then `vi.advanceTimersByTimeAsync(60_000)`: the state is still `"live"` and `states` contains no `"hub-not-answering"`.
  - In `webrtcSource.test.ts`, new `describe("WebRtcSource with a failing ICE server fetch (P30)")`:
    - `"answers a new session with public STUN when iceServers rejects"`: `iceServers: () => Promise.reject(new Error("x"))`. Start, `node.start`, `flush`. `hub().config` equals `{ iceServers: DEFAULT_ICE_SERVERS }`, and `setAnswer` is called with `("s1", 0, …)`.
    - `"answers an ICE restart when the refresh rejects"`: the first call resolves `[{urls:"turn:h"}]`, later calls reject. Connect, then `nodePeer().setConnectionState("failed")`, `flush`. `setAnswer` is last called with `("s1", 1, …)`.
- [ ] **Step 2: Run** both files. Expected: FAIL. Node: a restart offer is created. Hub: no answer, or an unhandled rejection that Vitest reports.
- [ ] **Step 3: Implement:**
  - `iceRestart`: right after the `gen`/`peer` check following the await, add `if (this.st === "live") return;` with a one-line comment (connected during the fetch; `onConnectionState` already cleared the fallback).
  - `answerFresh`: `const iceServers = await this.iceServers().catch(() => DEFAULT_ICE_SERVERS);`.
  - `answer` restart branch: catch the rejection and skip `setConfiguration` (keep the peer's config), then continue.
- [ ] **Step 4: Run** both files, then `cd web && npm test` and the typecheck. Expected: all PASS.
- [ ] **Step 5: Commit** `fix(p30): no ICE restart once live again; hub answers when ICE fetch fails`

### Task 3: Relay scripts (items 7, 8)

**Files:**
- Modify: `tools/turn/startup.sh`, `tools/turn/selftest.sh`, `tools/turn/deploy.sh`, `tools/turn/README.md` (the self-test exit code; the deploy reconciling)

- [ ] **Step 1: Baseline.** Run `shellcheck tools/turn/*.sh` and record the output. Run a grep for the leaks to fail first: `grep -nE 'sed .*TURN_SECRET|-hmac "\$SECRET"' tools/turn/*.sh`. Expected: matches (the leaks exist).
- [ ] **Step 2: `startup.sh`:**
  - **Secret read:** `read_secret()` retries `gcloud secrets versions access latest --secret=turn-shared-secret --quiet` up to 10 times with a delay of `min(2^i, 30)` s. If all fail, `systemctl stop coturn || true` and `exit 1`.
  - **First-boot install:** if `turnserver` is missing, run `systemctl mask coturn`, then `apt-get install`. Unmask it only after the config is written.
  - **Rendering:** read the template into a variable (`conf=$(md instance/attributes/turn-conf)`) and substitute the three markers with `${conf//@TURN_SECRET@/$TURN_SECRET}` etc. Write it with `printf '%s\n' "$conf" > /etc/turnserver.conf.new` (`printf` is a builtin, so no argv). Keep the chown, chmod and mv.
  - **Start:** then `systemctl unmask coturn`, `enable` and `restart`.
- [ ] **Step 3: `selftest.sh`:**
  - Compute `CRED` with `python3 -c 'import hmac,hashlib,base64,sys; s=sys.stdin.readline().rstrip("\n"); u=sys.argv[1]; print(base64.b64encode(hmac.new(s.encode(),u.encode(),hashlib.sha1).digest()).decode())' "$USERNAME"`. Feed the secret on stdin from `sudo sed -n ...`, so it is never in a variable or in argv.
  - `try` takes an expected outcome (`allow` or `refuse`) and increments `FAIL` when the outcome differs.
  - End with `PASS` and exit 0, or `FAIL (<n>)` and exit 1.
- [ ] **Step 4: `deploy.sh`:**
  - Add `NETWORK=${NETWORK:-default}` and the constants `TURN_ALLOW="udp:3478,tcp:3478,udp:49152-49252"`, `TURN_RANGES=0.0.0.0/0`, `TURN_TAGS=turn`.
  - New step "Network" before the firewall step: `g compute networks describe "$NETWORK"`, or print `network $NETWORK not found; set NETWORK=…` and `exit 1`.
  - Firewall create uses `--network="$NETWORK"`.
  - If the rule exists, read `--format=json` and compare the normalised allowed list, source ranges and target tags with the expected values (`python3`, or `--format='value(...)'` and sort). On a mismatch, run `g compute firewall-rules update allow-turn --allow=$TURN_ALLOW --source-ranges=$TURN_RANGES --target-tags=$TURN_TAGS` and print `updated`. Otherwise print `matches`.
  - The VM create uses `--network="$NETWORK"`.
- [ ] **Step 5: Verify statically.** `shellcheck tools/turn/*.sh`: no findings. `bash -n` passes on each script. The leak grep from Step 1 gives no matches. `grep -n 'TURN_SECRET' tools/turn/startup.sh` shows it only in the parameter expansion and the read.
- [ ] **Step 6: Commit** `fix(p30): relay scripts retry, never leak the secret, fail loud, reconcile the firewall`
- [ ] **Step 7: VM self-test (ask the owner first; billable).** Note the VM state (`gcloud compute instances describe hearthguard-turn --zone us-central1-a --project hearthguard-2026 --format='value(status)'`). With the owner's OK:
  - Run `tools/turn/deploy.sh`. Expect "matches" for the firewall and "metadata updated".
  - Start or reset the VM. Wait about 60 s.
  - Run `gcloud compute ssh hearthguard-turn ... --command 'sudo journalctl -u google-startup-scripts --no-pager | tail -20; systemctl is-active coturn'`. Expect `active`.
  - Copy `selftest.sh` over and run it. Expect PASS and exit 0.
  - Return the VM to its prior state.
  - Record the outputs for the item Log.
