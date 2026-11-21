# P30: WebRTC relay hardening (short design)

Queue item: `docs/queue/items/P30-webrtc-relay-hardening.md`. Background: `docs/superpowers/specs/2026-11-19-p27-phone-turn-relay-design.md`.

**Chain instructions (keep these):**
- You are already in this item's isolated worktree (`.worktrees/P30`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P30` first. It closes the item and then finishes the branch.
- Turbo: once the user approves this spec, invoke `super2powers:plan-execute <this spec's path>` in place of `superpowers:writing-plans`.

## Intent

Close the deferred Minor findings from P27's review that matter for the demo, without new features. The goal is that relay credentials never slow recovery and the relay scripts are safe to re-run. Success means each fix has a test that failed first, and the suites pass.

## Scope (the owner chose the recommended split, 2026-11-20)

**Fix now:** items 1–4 (client, `web/src/sources/webrtc`) and items 7–8 (`tools/turn`).

**Logged as waiting until after judging:**
- Item 5: prefetch only for households that can pair, outside `useMemo`. It edits `web/src/ui/hub/HubScreen.tsx`, which P15 is changing in parallel. The only gain is one wasted callable call per guest hub.
- Item 6: expiry independent of the client's clock. It needs a `getIceServers` change and a functions deploy, and P30 has neither `functions/` nor `hosted:firebase` in scope. Skew under the 5-minute margin is already harmless.

## Approaches

1. **(Chosen) Client 1–4 plus scripts 7–8, defer 5 and 6.** This covers the real recovery-latency gap and the scripts' safety gaps, with no deploy and no overlap with P15.
2. Client 1–4 only. Leaner, but it leaves a window on a fresh VM where coturn runs unauthenticated.
3. All eight. Needs a functions deploy and likely conflicts with P15.

## Design

### `iceServers.ts` (`makeIceServers`): items 1 and 4

- **Fresh:** `now < expiresAt − margin` returns the cached servers (unchanged).
- **Stale but valid (item 1):** `expiresAt − margin ≤ now < expiresAt` returns the cached servers at once and starts one background refresh. It shares the `inflight` promise, so there is never more than one fetch.
- **Expired or never loaded:** awaits the fetch (unchanged), with the 10 s timeout.
- **Negative cache (item 4):** after a failed or timed-out fetch, no new fetch is tried for 60 s (`failRetryMs`, injectable). During that window the function returns the cached servers if they are still valid, else `DEFAULT_ICE_SERVERS`. A failed background refresh keeps the stale-but-valid cache.
- **Logging (item 4):** each failed fetch logs `console.warn`, at most once per window, so once per 60 s at most. This replaces the single `console.debug`.
- **Tests:** fake `now` and a controllable fetch. Each new behaviour gets a test that fails against the current code.

### `nodeSession.ts` (`iceRestart`): item 2

- After `await this.iceServers()`, if the peer came back to `connected` in the meantime (`this.st === "live"`), abandon the restart: no offer, no answer timer. `onConnectionState("connected")` has already cleared the fallback timer.
- **Test:** the peer goes `disconnected`, the restart starts with a pending `iceServers` promise, the peer goes `connected`, then the promise resolves. Expect no `createOffer({ iceRestart })`, no `restartSession` write, the state stays `live`, and no `hub-not-answering` after the answer timeout.

### `webrtcSource.ts` (`answerFresh`, and the restart path in `answer`): item 3

- Wrap `await this.iceServers()` in try/catch. On a rejection, fall back to `DEFAULT_ICE_SERVERS` (public STUN) and carry on answering. Do the same in `answer`'s restart branch: on a rejection, keep the peer's current configuration and still answer.
- **Test:** inject an `IceServersFn` that rejects. The hub still answers the session, with a peer configured with STUN only, and there is no unhandled rejection.

### `tools/turn/startup.sh`: item 7

- **Retry the secret read:** up to about 10 attempts with backoff (the metadata or IAM path can be slow on first boot). On final failure, exit non-zero without starting coturn.
- **No default-config window:** before installing coturn on first boot, `systemctl mask coturn` (or a `policy-rc.d` that returns 101), so the package cannot start it with its default config. Unmask and start it only after the rendered config is in place. On later boots, stop coturn before rewriting the config if the render fails. Builder's call on the exact mechanism.
- **Secret out of process args:** stop passing the secret on `sed`'s command line. Render with bash parameter expansion (`${conf//@TURN_SECRET@/$secret}`) and write it to the file with a builtin (`printf`), so the secret never appears in `/proc/*/cmdline`.

### `tools/turn/selftest.sh`: item 7

- Exit non-zero if any check gives the wrong result (signed credentials refused, or the wrong password accepted). Print a final PASS or FAIL.
- Keep the secret out of `openssl`'s args too: compute the HMAC with `python3` (on Debian 12 by default), reading the secret from stdin.

### `tools/turn/deploy.sh`: item 8

- Check that the `default` network exists before the firewall and VM steps, and fail with a clear message if not. The network name becomes a `NETWORK` variable.
- If `allow-turn` exists, compare its allowed ports, source ranges and target tags with the expected values. Update any that differ with `gcloud compute firewall-rules update`, and say so.

### Verification

- `cd web && npm test`: all pass, including the new tests. For the record, each new test fails against the old code.
- `npm run build` (typecheck) passes.
- `shellcheck tools/turn/*.sh` is clean.
- **VM self-test, with the owner's OK** (starting the VM is billable): run `deploy.sh` against the existing resources (idempotent, metadata updated), reset the VM, and confirm coturn comes up. Run `selftest.sh` on the VM: PASS and exit 0. Optionally, a run with a deliberately wrong secret exits non-zero. Stop the VM afterwards if it was stopped before.
- The item Log records items 5 and 6 as waiting, with the reasons above.

## Left to the builder

- Backoff timings, and the exact way to block the package's auto-start.
- The test names and layout, following the existing `*.test.ts` files.
