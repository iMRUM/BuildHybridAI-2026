# P11 Phone Camera Node Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A phone opens `/node` from a hub QR code, streams one camera + mic to the hub over WebRTC (Firestore signaling), and appears on the hub as a normal `webrtc` source with auto-reconnect, Wake Lock and a ping command channel.

**Architecture:** A `SignalingStore` (Firestore doc `households/{hid}/sources/{sid}/session/current` + candidate subcollections) sits between a phone-side `NodeSession` (offerer, owns recovery) and a hub-side `WebRtcSource` (extends `StreamSource`, answers). A `CommandChannel` wraps the `"cmd"` data channel on both sides. `useHubSources` auto-restarts `webrtc` sources on `ended`. UI: phone option + QR on the hub, real `/node` screen on the phone.

**Tech Stack:** TypeScript, React 19, react-router 8, Firebase JS SDK 13 (Firestore), browser WebRTC + Wake Lock APIs, vitest + jsdom, `@firebase/rules-unit-testing`, new dep `qrcode` (MIT).

**Spec:** `docs/superpowers/specs/2026-11-18-p11-phone-camera-node-design.md`

**Chain instructions:** You are already in this item's isolated worktree (`.worktrees/P11`); do not create another worktree. When you reach `superpowers:finishing-a-development-branch`, run `/pick done P11` first.

## Global Constraints

- All commands run from `web/` in the worktree: unit `npm test`, rules `npm run test:rules`, types+build `npm run build`.
- ICE servers: exactly `[{ urls: "stun:stun.l.google.com:19302" }]`. No TURN.
- Session doc path: `households/{hid}/sources/{sourceId}/session/current`; candidates `.../current/nodeCandidates/{id}` and `.../current/hubCandidates/{id}`.
- SDP strings ≤ 20 000 chars; candidate strings ≤ 1 000; `sessionId` 1..64 chars.
- Data channel label `"cmd"`, ordered; messages `{ id, type, ...payload }`; reply timeout 5 s; unknown type → `{ type: "error", id, reason: "unknown command" }`.
- Node timings: ICE restart after `disconnected` for 3 s or on `failed`; fresh session if not `connected` 10 s after the restart. Hub: peer `failed`, or `disconnected` for 10 s, or a new `sessionId` → source `ended`. Tile says "Phone disconnected" once a previously live phone has been waiting 30 s.
- Pairing memory localStorage key `hearthguard.nodePairing`; join URL `${origin}/node?hid=<hid>&source=<sourceId>`.
- UI copy (exact): "Waiting for phone", "Phone disconnected", "Scan the QR code on the hub", "Another phone took over this camera", "This phone is signed in to a different account than the hub.", "Sign in with Google to pair a phone".
- Nothing in `web/src/triggers/` changes. UI text in English. No secrets. No deploy.
- Firestore rules are authored by the `firebase:firestore-rules-author` subagent (mandatory for `firestore.rules`).

## Review Focus

1. Hub writes an answer for a session the phone has already replaced → `setAnswer` is a transaction that no-ops when `sessionId` differs (Task 2 test).
2. React StrictMode / double tap calls `NodeSession.start` twice → one session, one camera open (Task 4 test).
3. Phone switches front→rear (new session) while hub is live → hub tile goes `ended` then live again with no click (Tasks 5 and 6 tests).
4. A second hub tab whose router is `locked` must not answer sessions → `canAnswer()` false means no answer written (Task 5 test).
5. Phone tab hidden then visible again → Wake Lock re-requested (Task 8 test).

---

### Task 1: Firestore rules for signaling

**Files:**
- Modify: `firestore.rules` (header comment + `match /sources/{sourceId}` block, ~lines 389-398)
- Test: `web/test/firestore.rules.test.ts` (new `describe("webrtc sessions")`)

**Interfaces:**
- Produces: the rules contract below, used by Task 2.

Rules contract (give this to the rules-author subagent verbatim):
- `session/current` read: members. Create, or a write that changes `sessionId`: members, `nodeUid == request.auth.uid`, parent source exists with `kind == "webrtc"`, `answer == null`, `restart == 0`, fields exactly `sessionId, offer, answer, nodeUid, camera, restart, updatedAt`.
- Same-`sessionId` node update (ICE restart): members, `nodeUid` unchanged and `== request.auth.uid`, changes only `offer, answer (to null), restart (> old), camera, updatedAt`.
- Same-`sessionId` hub update: primaries, changes only `answer` (to `{type:"answer", sdp}`) and `updatedAt`.
- Delete `current`: members.
- `nodeCandidates/{id}` create: members; `hubCandidates/{id}` create: primaries. Both read/delete: members; no update. Fields exactly `sessionId, restart, candidate, sdpMid, sdpMLineIndex, createdAt (== request.time)`.
- Shapes: `offer.type == "offer"`, `sdp` string 1..20000, `camera in ["front","rear"]`, `restart` int 0..1000, `updatedAt == request.time`, `candidate` string ≤ 1000, `sdpMid` string ≤ 32 or null, `sdpMLineIndex` int 0..16 or null.

- [ ] **Step 1: Write failing rules tests** in `describe("webrtc sessions")`, seeding a `webrtc` source `phoneA` and a `local` source `camA` under `alice`:
  - `alice` creates `current` on `phoneA` (succeeds); on `camA` (fails); with `nodeUid: "sam"` (fails).
  - `sam` (secondary) creates `current` with own uid on `phoneA` (succeeds); `sam` sets `answer` (fails); `alice` sets `answer` only (succeeds).
  - `mallory` reads/writes `current` and candidates (fails).
  - node ICE-restart update with `restart: 1, answer: null` (succeeds); with `restart: 0` again (fails); changing `nodeUid` on same session (fails).
  - replacing with a new `sessionId` by `sam` over `alice`'s session (succeeds: last writer wins).
  - `sam` creates `nodeCandidates` (succeeds) and `hubCandidates` (fails); candidate with extra key or 1001-char string (fails); update a candidate (fails); `sam` deletes candidates and `current` (succeeds).
  - offer sdp of 20 001 chars (fails); `camera: "side"` (fails).
- [ ] **Step 2: Run** `npm run test:rules` — expected: new tests FAIL (default deny).
- [ ] **Step 3: Dispatch `firebase:firestore-rules-author`** with the contract above and the test file; it edits `firestore.rules` and its header comment.
- [ ] **Step 4: Run** `npm run test:rules` — expected: all PASS (old and new).
- [ ] **Step 5: Commit** `feat(p11): firestore rules for webrtc signaling`

### Task 2: Signaling store

**Files:**
- Create: `web/src/sources/webrtc/signaling.ts` (types + interface + `ICE_SERVERS`)
- Create: `web/src/sources/webrtc/firestoreSignaling.ts`
- Create: `web/src/sources/webrtc/fakeSignaling.test-util.ts` (in-memory, shared between a node and a hub store)
- Test: `web/src/sources/webrtc/fakeSignaling.test.ts`, `web/test/signaling.emulator.test.ts` (emulator, run by `test:rules`)

**Interfaces:**
- Produces:
```ts
export const ICE_SERVERS: RTCIceServer[]; // [{ urls: "stun:stun.l.google.com:19302" }]
export type Camera = "front" | "rear";
export type Sdp = { type: "offer" | "answer"; sdp: string };
export type SessionDoc = { sessionId: string; offer: Sdp; answer: Sdp | null; nodeUid: string; camera: Camera; restart: number };
export type Cand = { sessionId: string; restart: number; candidate: string; sdpMid: string | null; sdpMLineIndex: number | null };
export type Side = "node" | "hub";
export interface SignalingStore {
  watchSession(cb: (s: SessionDoc | null) => void): () => void;
  /** Deletes old candidates of both sides, then writes a new current (answer null, restart 0). */
  startSession(s: Omit<SessionDoc, "answer" | "restart">): Promise<void>;
  /** Same session, new offer: answer → null, restart → given. */
  restartSession(sessionId: string, offer: Sdp, restart: number, camera: Camera): Promise<void>;
  /** Transaction: writes the answer only if current.sessionId === sessionId and current.restart === restart; returns whether it wrote. */
  setAnswer(sessionId: string, restart: number, answer: Sdp): Promise<boolean>;
  addCandidate(side: Side, c: Cand): Promise<void>;
  /** Candidates written by `side` for this session (any restart), each delivered once. */
  watchCandidates(side: Side, sessionId: string, cb: (c: Cand) => void): () => void;
  /** Deletes current if it is still this session. */
  endSession(sessionId: string): Promise<void>;
}
export function firestoreSignaling(db: Firestore, hid: string, sourceId: string): SignalingStore;
// test util
export function createFakeSignaling(): { store: SignalingStore; current(): SessionDoc | null; candidates(side: Side): Cand[] };
```

- [ ] **Step 1: Write failing tests** for the fake (`fakeSignaling.test.ts`): `startSession` notifies watchers and clears candidates; `setAnswer` with a stale `sessionId` returns `false` and leaves `answer` null (Review Focus 1); `setAnswer` with a stale `restart` returns `false`; `watchCandidates` filters by side and `sessionId`; `endSession` with a stale id is a no-op. Write the same scenarios as `signaling.emulator.test.ts` against `firestoreSignaling` using the emulator pattern in `web/test/household.emulator.test.ts` (signed-in `alice` with a seeded household and `webrtc` source).
- [ ] **Step 2: Run** `npm test -- fakeSignaling` and `npm run test:rules` — expected FAIL (modules missing).
- [ ] **Step 3: Implement** `signaling.ts`, the fake, and `firestoreSignaling.ts` (`onSnapshot` for watches, `runTransaction` for `setAnswer`, `writeBatch` deletes for candidate cleanup, `serverTimestamp()` for `updatedAt`/`createdAt`).
- [ ] **Step 4: Run** both commands — expected PASS.
- [ ] **Step 5: Commit** `feat(p11): firestore signaling store`

### Task 3: Command channel and fake peer

**Files:**
- Create: `web/src/sources/webrtc/commands.ts`
- Create: `web/src/sources/webrtc/fakePeer.test-util.ts` (fake `RTCPeerConnection` + linked fake data channels, used by Tasks 4-5)
- Test: `web/src/sources/webrtc/commands.test.ts`

**Interfaces:**
- Produces:
```ts
export type Command = { id: string; type: string; [k: string]: unknown };
export type Reply = { id: string; type: string; [k: string]: unknown };
export type Handler = (cmd: Command) => Omit<Reply, "id"> | Promise<Omit<Reply, "id">>;
export type ChannelLike = Pick<RTCDataChannel, "send" | "readyState" | "close"> & { addEventListener(t: "message" | "open" | "close", f: (e: any) => void): void };
export class CommandChannel {
  constructor(ch: ChannelLike, opts?: { handlers?: Record<string, Handler>; timeoutMs?: number; now?: () => number; newId?: () => string });
  send(cmd: { type: string; [k: string]: unknown }): Promise<Reply>; // rejects "command timed out" after timeoutMs (default 5000), "channel closed" if not open
  ping(): Promise<number>; // round-trip ms
  onCommand(cb: (cmd: Command) => void): () => void;
  close(): void;
}
export const PING_HANDLER: Record<string, Handler>; // { ping: c => ({ type: "pong", sentAt: c.sentAt }) }
// fakePeer.test-util.ts
export function createFakePeerPair(): { factory(cfg: RTCConfiguration): RTCPeerConnection; peers: FakePeer[] };
export class FakePeer /* implements the RTCPeerConnection subset used: addTrack, createDataChannel, ondatachannel/addEventListener("datachannel"|"track"|"icecandidate"|"connectionstatechange"), createOffer({iceRestart}), createAnswer, setLocalDescription, setRemoteDescription, addIceCandidate, connectionState, close; plus test hooks setConnectionState(s), emitTrack(kind), emitCandidate(str) */ {}
```
- [ ] **Step 1: Write failing tests:** ping over two linked fake channels returns a number ≥ 0 and the node side's `onCommand` sees `ping`; an unknown `type` gets `{ type: "error", reason: "unknown command" }`; no reply within `timeoutMs` rejects with "command timed out" (fake timers); `send` on a closed channel rejects "channel closed"; replies with unknown ids are ignored.
- [ ] **Step 2: Run** `npm test -- commands` — FAIL.
- [ ] **Step 3: Implement** `commands.ts` and the fake peer util.
- [ ] **Step 4: Run** `npm test -- commands` — PASS.
- [ ] **Step 5: Commit** `feat(p11): data channel command protocol`

### Task 4: Node session (phone side)

**Files:**
- Create: `web/src/sources/webrtc/nodeSession.ts`
- Test: `web/src/sources/webrtc/nodeSession.test.ts`

**Interfaces:**
- Consumes: `SignalingStore`, `ICE_SERVERS`, `Camera` (Task 2); `CommandChannel`, `PING_HANDLER`, fake peer (Task 3).
- Produces:
```ts
export type NodeState = "idle" | "connecting" | "live" | "reconnecting" | "hub-not-answering" | "taken-over" | "error";
export type NodeDeps = {
  signaling: SignalingStore; uid: string;
  getMedia(camera: Camera): Promise<MediaStream>;
  createPeer(cfg: RTCConfiguration): RTCPeerConnection;
  newId(): string;
  win?: Pick<Window, "addEventListener" | "removeEventListener">; doc?: Pick<Document, "addEventListener" | "removeEventListener" | "visibilityState">;
};
export class NodeSession {
  constructor(deps: NodeDeps);
  start(camera: Camera): Promise<MediaStream>; // idempotent while running with the same camera; a different camera = fresh session
  stop(): Promise<void>; // stops tracks, closes peer, endSession
  state(): NodeState; onState(cb: (s: NodeState, err?: string) => void): () => void;
  lastPingAt(): number | null; onPing(cb: () => void): () => void;
}
```
Behaviour (spec "Connection flow" step 1 and "Reconnect"): offer with tracks + `"cmd"` channel; `startSession`; trickle candidates via `addCandidate("node")`; apply `answer` when it appears for its `sessionId`+`restart`; apply hub candidates. `hub-not-answering` if no answer 15 s after an offer (keeps waiting). ICE restart and fresh-session timings per Global Constraints. Fresh session on window `online` and on `visibilitychange` to visible when not `live`. If `watchSession` shows another `sessionId`: stop tracks, close the peer, state `taken-over` (no further recovery). If it shows `null` while running: start a fresh session.
- [ ] **Step 1: Write failing tests** (fake signaling + fake peer, fake timers): `start` writes a session with the offer and camera and goes `connecting`; hub answer + `setConnectionState("connected")` → `live`; double `start("rear")` opens media once (Review Focus 2); `disconnected` 3 s → `restartSession` with `restart: 1` and `reconnecting`; still not connected 10 s later → new `sessionId`; `failed` → immediate ICE restart; a different `sessionId` in the store → `taken-over`, tracks stopped; no answer for 15 s → `hub-not-answering`; `online` event while `reconnecting` → fresh session; incoming `ping` command → `lastPingAt` set and `onPing` fires; `stop` → `endSession` called, tracks stopped, `idle`; `start("front")` while live on rear → new session with `camera: "front"`.
- [ ] **Step 2: Run** `npm test -- nodeSession` — FAIL.
- [ ] **Step 3: Implement** `NodeSession`.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(p11): phone node session with reconnect`

### Task 5: Hub `WebRtcSource` and manager support

**Files:**
- Modify: `web/src/sources/base.ts` (make track-end handling callable: rename private `onTrackEnded` → `protected markEnded()`; behaviour unchanged)
- Create: `web/src/sources/webrtc/webrtcSource.ts`
- Create: `web/src/sources/webrtc/index.ts` (re-exports)
- Modify: `web/src/sources/manager.ts` (add `addWebRtc`)
- Test: `web/src/sources/webrtc/webrtcSource.test.ts`, `web/src/sources/manager.test.ts` (add case)

**Interfaces:**
- Consumes: Tasks 2-3.
- Produces:
```ts
export type WebRtcDeps = { signaling: SignalingStore; createPeer(cfg: RTCConfiguration): RTCPeerConnection; canAnswer(): boolean; now?: () => number };
export class WebRtcSource extends StreamSource {
  constructor(doc: Source, deps: WebRtcDeps); // initial status "idle"
  ping(): Promise<number>;                       // rejects "phone not connected" when no open channel
  send(cmd: { type: string; [k: string]: unknown }): Promise<Reply>;
  lastRttMs(): number | null;
  everLive(): boolean;
  waitingSince(): number | null; // ms timestamp when it last entered starting after having been live; null otherwise
}
export function webrtcFactory(deps: (doc: Source) => WebRtcDeps): LiveSourceFactory;
// SourceManager
addWebRtc(input: { name: string; room: string }): Promise<LiveSource>; // kind "webrtc", modalities ["video","audio"], empty binding
```
Behaviour: `open()` watches the session; for a doc with `answer === null` and `canAnswer()`: new `sessionId` → new peer; same session with higher `restart` → renegotiate on the same peer. Answer via `setAnswer(sessionId, restart, …)`; trickle via `addCandidate("hub")`; apply `watchCandidates("node", sessionId)`. Resolve `open()` with a `MediaStream` of the remote tracks once a video track arrived and (an audio track arrived or 2 s passed). While live: a new `sessionId`, peer `failed`, or `disconnected` for 10 s → close peer, `markEnded()`. `stop()`/`close()` unsubscribes and closes the peer. The `"cmd"` channel arrives via `datachannel`; wrap it in `CommandChannel`.
- [ ] **Step 1: Write failing tests:** node+hub over fake signaling and fake peers: hub answers, emits tracks → `live` with a stream holding video+audio; `canAnswer()` false → no answer written, stays `starting` (Review Focus 4); restart with `restart: 1` on same session → answer re-written, still `live`, same stream object; new `sessionId` while live → `ended` (Review Focus 3, hub half); `disconnected` 10 s → `ended`; `failed` → `ended`; video only + 2 s → `live` with one track; `ping()` returns RTT and `lastRttMs()` is set; `ping()` before connected rejects "phone not connected"; `stop()` unsubscribes (no answer for later sessions). `manager.test.ts`: `addWebRtc` saves `{ kind: "webrtc", modalities: ["video","audio"] }` and builds via the registered factory. Existing `base.ts`/`local.test.ts` tests stay green.
- [ ] **Step 2: Run** `npm test -- webrtcSource manager` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test` — all PASS.
- [ ] **Step 5: Commit** `feat(p11): hub webrtc source`

### Task 6: Hub auto-restart for phone sources

**Files:**
- Modify: `web/src/ui/hub/useHubSources.ts` (`track()` status listener; `HubSourceManager` gains `"addWebRtc"`)
- Test: `web/src/ui/hub/useHubSources.test.tsx`

**Interfaces:**
- Consumes: `LiveSource.kind`.
- Produces: unchanged hook signature; `HubSourceManager = Pick<SourceManager, "load" | "list" | "addLocal" | "addFile" | "addWebRtc" | "provideFile" | "remove">`.

Behaviour: when a tracked source with `kind === "webrtc"` reports `ended`, schedule (`setTimeout(…, 0)`) the same teardown+run that `retry(id)` does (respecting `restarting` and removal). Other kinds unchanged.
- [ ] **Step 1: Write failing tests:** a fake `webrtc` source that goes `live` then `ended` gets `start()` called a second time and its pipeline re-attached to the router, with no `retry` call (Review Focus 3, hub half); a `local` source that ends is not restarted; a removed `webrtc` source that ends is not restarted.
- [ ] **Step 2: Run** `npm test -- useHubSources` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS (existing cases too).
- [ ] **Step 5: Commit** `feat(p11): hub restarts phone sources by itself`

### Task 7: Hub UI — add phone, QR, phone tile

**Files:**
- Create: `web/src/sources/webrtc/pairing.ts` (join URL, parse, remembered pairing)
- Create: `web/src/ui/hub/PairPhoneQr.tsx`
- Modify: `web/src/ui/hub/AddSourcePanel.tsx`, `web/src/ui/hub/SourceTile.tsx`, `web/src/ui/hub/HubScreen.tsx`, `web/src/ui/hub/hub.css`, `web/package.json` (add `qrcode` + `@types/qrcode`)
- Test: `web/src/sources/webrtc/pairing.test.ts`, `web/src/ui/hub/components.test.tsx`, `web/src/ui/hub/HubScreen.test.tsx`

**Interfaces:**
- Consumes: `WebRtcSource` (`ping`, `lastRttMs`, `everLive`, `waitingSince`), `webrtcFactory`, `firestoreSignaling`, `ICE_SERVERS`, `addWebRtc`.
- Produces:
```ts
// pairing.ts
export type Pairing = { hid: string; sourceId: string };
export function joinUrl(origin: string, p: Pairing): string;            // `${origin}/node?hid=…&source=…` (URL-encoded)
export function parsePairing(search: string): Pairing | null;
export function loadPairing(storage?: Storage): Pairing | null;         // key "hearthguard.nodePairing", try/catch
export function savePairing(p: Pairing, storage?: Storage): void;
export function clearPairing(storage?: Storage): void;
// PairPhoneQr.tsx
export function PairPhoneQr(props: { url: string; toDataUrl?: (text: string) => Promise<string> }): JSX.Element; // img alt "QR code to pair a phone" + the URL as text + Copy button
// tile helper (SourceTile.tsx, exported for tests)
export function phoneStatusText(v: HubSourceView, now: number): string | null; // webrtc only: "Waiting for phone" | "Reconnecting…" | "Phone disconnected"
```
Behaviour:
- `AddSourcePanel` gets props `canPairPhone: boolean` and `hid: string`; a "Phone camera" choice (name + room only). Submitting it calls `manager.addWebRtc`, then shows `PairPhoneQr` for `joinUrl(location.origin, { hid, sourceId })` with "Waiting for phone…" and a Done button (the panel stays open until Done). When `!canPairPhone` the choice is disabled with the text "Sign in with Google to pair a phone".
- `SourceTile` for `webrtc`: in `starting`/`idle` shows `phoneStatusText` instead of "Connecting…" ("Waiting for phone" if never live; "Reconnecting…" if `waitingSince` < 30 s ago; "Phone disconnected" after 30 s). In `live` shows a Ping button and the last RTT ("Ping 42 ms"). A "Show QR" link opens `PairPhoneQr` for that source. New optional props `hid` and `origin` (default `location.origin`).
- `HubScreen.WithHousehold` registers `webrtc` on its `SourceManager`: `manager.registerKind("webrtc", webrtcFactory((doc) => ({ signaling: firestoreSignaling(db, uid, doc.id), createPeer: (c) => new RTCPeerConnection(c), canAnswer: () => routerState.current !== "locked" })))`, where `routerState` is a ref kept in sync from `useHubRouter(router).state` in `HubBody` (pass a setter down, or lift the ref; implementer's choice). Pass `canPairPhone={!household.household.anonymous}` and `hid` to the panel and tiles.
- [ ] **Step 1: Write failing tests:** `pairing.test.ts` (round trip of `joinUrl`/`parsePairing`, missing params → null, storage throwing → null/no throw); `components.test.tsx`: Phone camera option calls `addWebRtc({ name, room })` and then shows an img with alt "QR code to pair a phone" and the join URL text; disabled with "Sign in with Google to pair a phone" when `canPairPhone` is false; webrtc tile texts for never-live / 10 s waiting / 31 s waiting; Ping button shows "Ping 42 ms" from a fake source whose `ping()` resolves 42. `HubScreen.test.tsx`: a guest household disables the phone option.
- [ ] **Step 2: Run** `npm test -- pairing components HubScreen` — FAIL.
- [ ] **Step 3: `npm install qrcode @types/qrcode`; implement** (`PairPhoneQr` default `toDataUrl` = `QRCode.toDataURL`).
- [ ] **Step 4: Run** `npm test` and `npm run build` — PASS.
- [ ] **Step 5: Commit** `feat(p11): pair a phone from the hub with a QR code`

### Task 8: Node screen with Wake Lock

**Files:**
- Modify: `web/src/ui/node/NodeScreen.tsx`
- Create: `web/src/ui/node/useWakeLock.ts`, `web/src/ui/node/node.css`
- Test: `web/src/ui/node/NodeScreen.test.tsx`, `web/src/ui/node/useWakeLock.test.ts`

**Interfaces:**
- Consumes: `NodeSession` (Task 4), `firestoreSignaling`, `pairing.ts` (Task 7), `useAuth`, `getDoc` of the source doc, `setLastMode("node")`.
- Produces:
```ts
export function useWakeLock(active: boolean, nav?: Navigator, doc?: Document): { state: "off" | "on" | "unsupported" | "denied" };
export function NodeScreen(props?: { deps?: { session?: (p: Pairing) => NodeSession; readSource?: (p: Pairing) => Promise<{ name: string; room: string } | "denied" | "missing"> } }): JSX.Element;
```
Behaviour:
- Pairing = `parsePairing(location.search)` ?? `loadPairing()`; params win and are saved. None → heading "Camera node" and "Scan the QR code on the hub".
- `readSource` denied → "This phone is signed in to a different account than the hub."; missing → "This camera was removed on the hub." with a "Forget" button (`clearPairing`).
- Otherwise: "<name> · <room>", Front/Rear choice (default rear), Start. While running: muted self-preview, status line from `NodeState` ("Connecting…", "Live", "Reconnecting…", "Hub not answering", "Another phone took over this camera"), wake-lock line ("Screen stays on" / "Screen may turn off: keep this page open" for unsupported/denied), "Last ping 12 s ago" when `lastPingAt` set, Stop.
- `useWakeLock`: requests `"screen"` when `active`, re-requests on `visibilitychange` to visible (Review Focus 5), releases on inactive/unmount.
- [ ] **Step 1: Write failing tests:** no pairing → instruction text; params saved to storage; denied → the different-account text; Start calls `session.start("rear")`; switching to Front then Start calls `start("front")`; `taken-over` state shows "Another phone took over this camera"; Stop calls `session.stop()`. `useWakeLock`: requests on active; hidden→visible re-requests; no `navigator.wakeLock` → `unsupported`; request rejects → `denied`.
- [ ] **Step 2: Run** `npm test -- NodeScreen useWakeLock` — FAIL.
- [ ] **Step 3: Implement** (default deps: `new NodeSession({ signaling: firestoreSignaling(db, p.hid, p.sourceId), uid: user.uid, getMedia: (c) => navigator.mediaDevices.getUserMedia({ video: { facingMode: c === "rear" ? "environment" : "user" }, audio: true }), createPeer: (cfg) => new RTCPeerConnection(cfg), newId: () => crypto.randomUUID() })`).
- [ ] **Step 4: Run** `npm test` and `npm run build` — PASS.
- [ ] **Step 5: Commit** `feat(p11): camera node screen with wake lock`

### Task 9: LAN dev setup, docs and Pixel check

**Files:**
- Modify: `web/src/firebase/app.ts` (emulator host = `location.hostname`), `firebase.json` (`"host": "0.0.0.0"` for auth, firestore, storage emulators), `web/package.json` (script `"dev:lan": "vite --host"`)
- Create: `web/src/sources/webrtc/README.md` (architecture in 10 lines, signaling schema, the Pixel setup: run emulators + `npm run dev:lan`, Chrome flag `chrome://flags/#unsafely-treat-insecure-origin-as-secure` with `http://<laptop-ip>:<port>`, sign in with the same emulator account; the manual checklist below; P12 hand-off `send({ type: "play-sound", … })`)

- [ ] **Step 1: Make the edits.** `connectAuthEmulator(auth, \`http://${location.hostname}:9099\`)`, `connectFirestoreEmulator(db, location.hostname, 8080)`, `connectStorageEmulator(storage, location.hostname, 9199)`.
- [ ] **Step 2: Run** `npm test`, `npm run test:rules`, `npm run build` — all PASS; `npx firebase-tools@latest emulators:start --only auth,firestore,storage` starts and logs `0.0.0.0` hosts (stop it after).
- [ ] **Step 3: Commit** `chore(p11): LAN dev for phone testing, webrtc README`
- [ ] **Step 4: Manual Pixel 7a check with the owner** (record results in the item Log): (a) scan QR from the hub → sign in → Start → hub tile live, motion near the phone produces a trigger on the tile/debug; (b) hub Ping shows RTT, phone shows last ping; (c) 30 min streaming with screen on; (d) phone Wi-Fi off 5 s then on → hub tile live again without a click; (e) reload the hub tab → phone recovers; (f) switch to Front → hub tile restarts by itself. Any failure goes back to the owning task.
