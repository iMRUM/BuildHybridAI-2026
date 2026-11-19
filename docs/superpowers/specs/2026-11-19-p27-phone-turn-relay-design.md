# P27: Phone node on home Wi-Fi, with a TURN relay and an ICE-failure hint (design)

Queue item: `docs/queue/items/P27-phone-node-on-home-wi-fi-turn-fallback.md`. Project design: `docs/superpowers/specs/2026-11-17-hearthguard-design.md` (§2, §5.1, §5.6).

**Chain instructions (keep these):**
- You are already in this item's isolated worktree (`.worktrees/P27`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P27` first. It closes the item and then finishes the branch.
- Turbo: once the user approves this spec, invoke `super2powers:plan-execute <this spec's path>` in place of `superpowers:writing-plans`.

## Intent and why

"Ready" (spec §2) needs the Pixel 7a working as a camera node over the home network. P11 found that Android 17 blocks Chrome's local-network traffic (`ACCESS_LOCAL_NETWORK` uid mode `ignore`, even with "Nearby devices" allowed). The laptop's ufw also drops inbound UDP by default. The phone and the hub share one public address, so with public STUN alone, ICE fails after about 17 s. The phone then shows "Reconnecting…" forever, with no explanation. P11 passed only over USB with a local coturn relay.

This item adds a TURN relay that the phone can reach from the internet, and a plain-words message on the node screen when no path works.

## Goals

- The Pixel 7a on the same home Wi-Fi as the hub laptop streams to the hub. No USB, no Chrome flags, laptop firewall at its defaults. The tile goes live and Ping works.
- No TURN secret appears in the repo or the client bundle. Clients get short-lived, per-user credentials.
- When ICE cannot connect, the node screen says so and says what to try.
- The relay is used only when a direct path fails, and its cost stays well under the budget alert.

## Non-goals

- A new recovery scheme. The phone still owns recovery (P11). This item adds a route and a message only.
- TURN over TLS on 443 (`turns:`) for networks that block UDP and port 3478. It is left as an option for later (see *Left to the builder*).
- Hub-side UI changes. The hub tile already shows whether the source is live.
- Relaying for the "Try the demo" household. Its sources are bundled files.

## Anti-goals

- A long-lived TURN password in the client, the repo, a Devpost field or the testing instructions.
- An open relay that strangers can use, or one that can reach private addresses or the cloud metadata server (SSRF through TURN).
- Third-party infrastructure. **The owner chose an all-Google stack** (2026-11-19) over Cloudflare Realtime TURN, which had been the first proposal.

## Constraints

- Hackathon rules (spec §3). AI stays entirely on Firebase AI Logic, since a relay only moves encrypted packets. No secrets in the submission. No third-party logos.
- Firebase project `hearthguard-2026`, Blaze plan, `us-central1`. Callables follow the existing `onCall({ region: "us-central1" })` pattern in `functions/src/index.ts`.
- Develop against the emulators. This item has `hosted:firebase`, so it deploys the Function and creates the VM in the shared project. Ask the owner before the first run that creates billable resources.
- Privacy: media is DTLS-SRTP encrypted end to end. The relay forwards ciphertext and cannot see frames or hear audio. Say this in the webrtc README; the architecture README (P18) picks it up.
- The final check must run against the **hosted** app. The phone cannot reach the laptop's emulators over the LAN either, and HTTPS hosting removes the need for the Chrome flag.

## Approaches

1. **Cloudflare Realtime TURN.** A hosted service with a callable for short-lived credentials. 1,000 GB/month free, then $0.05/GB, and no server to run. *Rejected by the owner:* they want everything on Firebase or Google.
2. **coturn on a Compute Engine e2-micro in the same Google Cloud project (chosen).** coturn runs in TURN REST mode (`use-auth-secret`). A Firebase callable signs short-lived credentials with an HMAC over a shared secret kept in Secret Manager. There is one small VM to maintain. Egress beyond the free 1 GB/month costs about $0.12/GB.
3. **A relay on the hub laptop.** *Does not work:* Android blocks Chrome from reaching anything on the LAN, and the laptop is on the LAN.

## Design (decided)

### 1. The relay: `tools/turn/`

- **VM:** `hearthguard-turn`. An e2-micro in a free-tier zone of `us-central1`, Debian 12, standard persistent disk (the free tier covers 30 GB). It gets a reserved static external IP and the network tag `turn`.
- **Firewall rule** `allow-turn` for tag `turn`, from `0.0.0.0/0`: UDP and TCP 3478, plus UDP 49152–49252 (the relay port range, kept small on purpose).
- **coturn** from the Debian package. Config template `tools/turn/turnserver.conf.tmpl`:
  - `use-auth-secret`, with `static-auth-secret` loaded at boot from Secret Manager (see below). `realm=hearthguard`.
  - `external-ip=<static IP>/<internal IP>`, `listening-port=3478`, `min-port=49152`, `max-port=49252`.
  - `no-tls`, `no-dtls`, `no-cli`, `no-multicast-peers`, `fingerprint`.
  - `denied-peer-ip` for every private, loopback, link-local and CGNAT range, including `169.254.169.254` (the metadata server). Both peers are on the public internet, so the relay never needs to reach them.
  - Limits: `user-quota=4`, `total-quota=40`, and a per-session `max-bps` that leaves room for one node's video (about 2 Mbps).
- **Secret:** the Secret Manager secret `turn-shared-secret` holds 32+ random bytes. It is generated once by the deploy script and never printed. The VM's service account gets `roles/secretmanager.secretAccessor` on that one secret only. The startup script reads it with `gcloud secrets versions access`, writes it into `/etc/turnserver.conf` (mode 600, owner `turnserver`), and restarts coturn.
- **Deploy script** `tools/turn/deploy.sh`. It is idempotent and each step skips itself if done: enable the APIs (Compute, Secret Manager), create the secret, reserve the IP, create the firewall rule and the VM with `startup.sh` as `startup-script` metadata, then print the IP. `tools/turn/README.md` covers deploy, rotating the secret, stopping or deleting the VM, and cost.

### 2. Credentials: callable `getIceServers` (`functions/src/turn.ts`)

- `onCall({ region: "us-central1", enforceAppCheck: true, secrets: [TURN_SECRET] })`, where `TURN_SECRET = defineSecret("turn-shared-secret")` and `TURN_HOST = defineString("TURN_HOST")` (the static IP, set in `functions/.env.hearthguard-2026`, which is not a secret).
- Auth: a signed-in, **non-anonymous** user. Otherwise `unauthenticated` or `permission-denied`. Demo (anonymous) users have no phone sources.
- The response is `{ iceServers, expiresAt }`:
  - `{ urls: "stun:stun.l.google.com:19302" }`
  - `{ urls: ["turn:<host>:3478?transport=udp", "turn:<host>:3478?transport=tcp"], username: "<expiry>:<uid>", credential: base64(HMAC-SHA1(secret, username)) }`
  - `expiry` = now + 24 h, in unix seconds. This is the coturn REST convention.
- A pure helper `turnCredentials(secret, uid, nowSec, ttlSec)` is unit-tested against a fixed vector (computed with `openssl`). The rest of the callable gets a small unit test with a mocked secret and host. Missing secret or host in the emulator: return STUN only, without an error.

### 3. Client: where ICE servers come from (`web/src/sources/webrtc/iceServers.ts`)

- `getIceServers(): Promise<RTCIceServer[]>`, in this order:
  1. `VITE_ICE_SERVERS`, if set and valid. This is the dev override (the USB recipe from P11 keeps working).
  2. The callable, with a 5 s timeout. The result is cached in memory until 5 minutes before `expiresAt`.
  3. Otherwise `DEFAULT_ICE_SERVERS` (public STUN), and log `console.debug` once.
- `iceTransportPolicy` stays `"all"`. ICE prefers host and server-reflexive pairs, so the relay is used only when no direct pair works. That is how the "relay only when direct fails" goal is met.
- `nodeSession.ts` and `webrtcSource.ts` get the servers through an injectable option (default `getIceServers`). They await it before each `createPeer` (fresh session or new hub peer). A fetch never blocks recovery for more than the timeout. The static `ICE_SERVERS` export is removed. The existing tests inject a stub.
- **Credential expiry (builder's call):** credentials last 24 h. Before each ICE restart, the phone calls `pc.setConfiguration({ ...pc.getConfiguration(), iceServers: await getIceServers() })`. The hub does the same before answering a restart offer on its existing peer. A relayed stream therefore never fails a restart because of stale credentials. If coturn rejects an expired allocation refresh, the normal ladder (ICE restart with fresh credentials) recovers within about 3 s. Tests cover the `setConfiguration` call on restart on both sides.

### 4. Node screen: "Can't connect" (`nodeSession.ts`, `web/src/ui/node/NodeScreen.tsx`)

- New `NodeState` `"cant-connect"`. It is distinct from `"hub-not-answering"`, where the problem is the hub, not the network.
- **When it turns on (builder's call, per attempt):** an attempt is a fresh session or an ICE restart that got the hub's answer. The state turns on when such an attempt reaches ICE `failed` without having reached `connected`. It does not matter whether an earlier attempt in the same run was live.
- **It stays on:** like `hub-not-answering` (the `waitingLabel` pattern in `nodeSession.ts`), it stays on while recovery steps run underneath. `freshSession` and `iceRestart` do not overwrite it with `reconnecting`. It clears only on `live`, or when `hub-not-answering` takes over (no answer at all), or on Stop.
- Recovery timers are unchanged.
- Text (`role="status"`), in plain words:
  > **Can't reach the hub.** The hub answered, but no network path between this phone and the hub works.
  > Try: make sure both have internet, switch this phone between Wi-Fi and mobile data, and keep the hub tab open. Still trying…
- No line about an Android or Chrome "Local network" permission. Checking for one is queue item P28, which comes after this item.

### 5. Verification (Done when)

1. Emulators: all unit tests pass. That includes the credential vector, the callable, `getIceServers` order, cache and timeout, the `cant-connect` transitions in `nodeSession.test.ts`, and the node screen text.
2. Deploy: run `tools/turn/deploy.sh` (after the owner says yes), then deploy functions and hosting.
3. Pixel 7a on home Wi-Fi, hosted app, no USB, no flags, ufw at its defaults: pair, Start, tile live, Ping works. `chrome://webrtc-internals` on the hub shows the selected candidate pair is `relay`.
4. Direct path still preferred: a node tab in a second Chrome profile on the hub laptop connects with a `host` pair, not `relay`.
5. No secret leaks: grep the repo and `web/dist` for the secret value and for `credential` literals. Only the callable's output has credentials.
6. Hint, cold start: stop coturn, then Start on the Pixel (Wi-Fi, so no direct path). The phone shows "Can't reach the hub" within about 20 s of the hub's answer. Mid-stream: stop coturn while the stream is live. The hint appears after the ICE restart fails (about 30 s; that is expected, not a limit). Start coturn again and the phone goes live without a click. Unit tests pin both transitions with fake timers.
7. Cost: after a 30-minute relayed stream, check the VM egress in billing or monitoring and record it in the item Log, with the monthly estimate.

## Cost (estimate)

- An e2-micro VM in `us-central1` is in the always-free tier (one instance per month). The 10 GB standard disk is free.
- A static external IPv4 that is in use may cost about $0.005/h (about $3.60/month). Check the billing SKU after deploy and record it.
- Egress: the phone's video at about 1.5 Mbps is about 0.7 GB/h through the relay, only when relayed. The first 1 GB/month is free, then about $0.12/GB, so about $0.08/h of relayed streaming. Well under the budget alert.
- The VM is deleted after judging ends (2026-12-16). Put this in `tools/turn/README.md`.

## Left to the builder

- The exact `max-bps` and quota values, the VM image and the zone within the free-tier region.
- Whether `startup.sh` installs coturn on every boot or only on the first.
- Whether to add a `turns:` TLS listener on 443 later. That needs a hostname and a certificate. Not now.
- How long the cache margin and the callable timeout are, within the limits above.
- The test layout, following the existing `*.test.ts` conventions in `functions/src` and `web/src/sources/webrtc`.
