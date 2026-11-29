import { doc, getDoc } from "firebase/firestore";
import { applyThemeChoice, readThemeChoice } from "../shell/theme";
import { ErrorState, Loading } from "../shell/states";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router";
import { useAuth } from "../../auth/AuthProvider";
import { playSoundHandler, speakHandler } from "../../actions/nodeHandlers";
import { checkinHandler } from "../../checkin/nodeHandler";
import { firebaseCheckinIO } from "../../checkin/cloudCheckin";
import { runCheckin } from "../../checkin/session";
import type { CheckinResult } from "../../rules/model";
import { sharedPlayer, type SoundPlayer } from "../../actions/player";
import { firebaseConfig } from "../../firebase/config";
import { db, storageEmulatorOrigin } from "../../firebase/app";
import type { Handler } from "../../sources/webrtc/commands";
import { setLastMode } from "../../modes";
import type { Camera } from "../../sources/webrtc";
import { firestoreSignaling, NodeSession, randomId, type NodeState } from "../../sources/webrtc";
import { cloudIceServers } from "../../sources/webrtc/cloudIceServers";
import { nodeMediaConstraints } from "../../sources/webrtc/media";
import { clearPairing, loadPairing, parsePairing, savePairing, type Pairing } from "../../sources/webrtc/pairing";
import { useWakeLock } from "./useWakeLock";
import { useIdleDim } from "./useIdleDim";
import { Mark } from "../shell/Mark";
import "./node.css";

type SourceInfo = { name: string; room: string };
type ReadSource = (p: Pairing) => Promise<SourceInfo | "denied" | "missing">;
type Deps = {
  session?: (p: Pairing, handlers: Record<string, Handler>) => NodeSession;
  readSource?: ReadSource;
  player?: SoundPlayer;
  /** The voice check-in this phone runs when the hub asks (P34). */
  checkin?: () => Promise<CheckinResult>;
  /** P78 night light: how long untouched before the screen dims (tests shorten it). */
  dimAfterMs?: number;
};

const defaultReadSource: ReadSource = async (p) => {
  try {
    const snap = await getDoc(doc(db, `households/${p.hid}/sources/${p.sourceId}`));
    if (!snap.exists()) return "missing";
    const d = snap.data() as { name?: string; room?: string };
    return { name: d.name ?? "Camera", room: d.room ?? "" };
  } catch (e) {
    if ((e as { code?: string }).code === "permission-denied") return "denied";
    throw e;
  }
};

const STATUS: Record<NodeState, string> = {
  idle: "",
  connecting: "Connecting…",
  live: "Watching",
  reconnecting: "Reconnecting…",
  "cant-connect": "Can't reach the hub",
  "hub-not-answering": "Hub not answering",
  "taken-over": "Another phone took over this camera",
  error: "",
};
const RUNNING: readonly NodeState[] = ["connecting", "live", "reconnecting", "cant-connect", "hub-not-answering"];
const CANT_CONNECT_HINT =
  "The hub answered, but no network path between this phone and the hub works. Try: make sure both have internet, switch this phone between Wi-Fi and mobile data, and keep the hub tab open. On Android, turn Chrome's Nearby devices permission off and on again (Settings → Apps → Chrome → Permissions), then come back here and tap Start. Still trying…";

type Loaded =
  | { status: "loading" }
  | { status: "ready"; info: SourceInfo }
  | { status: "denied" }
  | { status: "missing" }
  | { status: "failed"; message: string };

function useNow(enabled: boolean, everyMs = 3000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [enabled, everyMs]);
  return now;
}

export function NodeScreen({ deps }: { deps?: Deps } = {}) {
  const { search } = useLocation();
  const [forgotten, setForgotten] = useState(false);
  const pairing = useMemo(() => (forgotten ? null : (parsePairing(search) ?? loadPairing())), [search, forgotten]);
  const hid = pairing?.hid;
  const sourceId = pairing?.sourceId;

  useEffect(() => {
    setLastMode("node");
  }, []);
  useEffect(() => {
    if (hid && sourceId) savePairing({ hid, sourceId });
  }, [hid, sourceId]);

  if (!hid || !sourceId) {
    return (
      <div className="node">
        <h1>Use this phone as a camera</h1>
        <ol className="node-steps">
          <li>
            On the laptop hub, press <strong>+ Add a camera</strong>, then <strong>A phone</strong>.
          </li>
          <li>Scan the code with this phone's camera.</li>
          <li>Stand the phone facing the room and tap Start.</li>
        </ol>
      </div>
    );
  }
  return (
    <PairedNode
      key={`${hid}/${sourceId}`}
      pairing={{ hid, sourceId }}
      deps={deps}
      onForget={() => {
        clearPairing();
        setForgotten(true);
      }}
    />
  );
}

function PairedNode({ pairing, deps, onForget }: { pairing: Pairing; deps?: Deps; onForget: () => void }) {
  const { user } = useAuth();
  const uid = user?.uid;
  const readSource = deps?.readSource ?? defaultReadSource;
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoaded({ status: "loading" });
    readSource(pairing)
      .then((r) => {
        if (!alive) return;
        setLoaded(r === "denied" ? { status: "denied" } : r === "missing" ? { status: "missing" } : { status: "ready", info: r });
      })
      .catch((e) => alive && setLoaded({ status: "failed", message: e instanceof Error ? e.message : String(e) }));
    return () => {
      alive = false;
    };
    // readSource is a stable default or an injected test double.
  }, [pairing.hid, pairing.sourceId, attempt]);

  if (loaded.status === "loading")
    return (
      <div className="node">
        <h1>Camera</h1>
        <Loading label="Loading this camera…" />
      </div>
    );
  if (loaded.status === "denied")
    return (
      <div className="node">
        <h1>Camera</h1>
        <ErrorState message="This phone is signed in to a different account than the hub." />
        <button type="button" onClick={onForget}>Forget</button>
      </div>
    );
  if (loaded.status === "missing")
    return (
      <div className="node">
        <h1>Camera</h1>
        <p>This camera was removed on the hub.</p>
        <button type="button" onClick={onForget}>Forget</button>
      </div>
    );
  if (loaded.status === "failed")
    return (
      <div className="node">
        <h1>Camera</h1>
        <ErrorState message={`Couldn't load this camera: ${loaded.message}`} onRetry={() => setAttempt((n) => n + 1)} />
      </div>
    );
  return <Running pairing={pairing} uid={uid} info={loaded.info} makeSession={deps?.session} player={deps?.player} checkin={deps?.checkin} dimAfterMs={deps?.dimAfterMs} />;
}

type Played = { sound: string; at: number };

function Running({ pairing, uid, info, makeSession, player: injected, checkin, dimAfterMs }: { pairing: Pairing; uid?: string; info: SourceInfo; makeSession?: Deps["session"]; player?: SoundPlayer; checkin?: Deps["checkin"]; dimAfterMs?: number }) {
  const player = useMemo(() => injected ?? sharedPlayer(), [injected]);
  const [played, setPlayed] = useState<Played | null>(null);
  const session = useMemo(() => {
    const onPlayed = (sound: string, at: number) => setPlayed({ sound, at });
    // The mic this phone already streams to the hub: the check-in's fallback where a second capture is silent.
    let created: { stream(): MediaStream | null } | null = null;
    const liveAudio = () => created?.stream()?.getAudioTracks().find((t) => t.readyState === "live") ?? null;
    const handlers = {
      ...playSoundHandler(
        player,
        { origin: location.origin, bucket: firebaseConfig.storageBucket, emulatorOrigin: storageEmulatorOrigin() },
        onPlayed,
      ),
      ...speakHandler(player, onPlayed),
      ...checkinHandler(checkin ?? (() => runCheckin(firebaseCheckinIO({ liveAudio })))),
    };
    const made = makeSession
      ? makeSession(pairing, handlers)
      : new NodeSession({
            handlers,
            signaling: firestoreSignaling(db, pairing.hid, pairing.sourceId),
            uid: uid ?? "",
            getMedia: (c) =>
              navigator.mediaDevices.getUserMedia(nodeMediaConstraints(c)),
            createPeer: (cfg) => new RTCPeerConnection(cfg),
            iceServers: cloudIceServers,
            newId: randomId,
          });
    created = made;
    return made;
    // One session per pairing; deps are fixed for the life of the screen.
  }, [pairing.hid, pairing.sourceId, uid]);

  const [camera, setCamera] = useState<Camera>("rear");
  const [st, setSt] = useState<{ state: NodeState; err?: string }>({ state: session.state() });
  const [stream, setStream] = useState<MediaStream | null>(session.stream());
  const [, bump] = useState(0);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    setSt({ state: session.state() });
    setStream(session.stream());
    const offs = [
      session.onState((state, err) => setSt({ state, err })),
      session.onStream(setStream),
      session.onPing(() => bump((n) => n + 1)),
    ];
    return () => {
      offs.forEach((off) => off());
      void session.stop();
    };
  }, [session]);

  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream, st.state]);

  const running = RUNNING.includes(st.state);
  const wake = useWakeLock(running);
  // P78 (decision 8b): live is full screen and dark; the app header steps aside until Stop.
  // Dark in every theme (P90): a bright frame would defeat the night light. A layout effect, so the theme is
  // back before the next screen paints.
  useLayoutEffect(() => {
    if (!running) return;
    const html = document.documentElement;
    html.dataset.fullscreen = "node";
    html.dataset.theme = "dark";
    return () => {
      delete html.dataset.fullscreen;
      // The device's newest choice (P90): it may have changed in another tab while live.
      applyThemeChoice(readThemeChoice());
    };
  }, [running]);
  // Only "Watching" may dim: any other status (reconnecting, can't reach the hub) wakes the screen.
  const night = useIdleDim(running && st.state === "live", st.state, dimAfterMs);
  const now = useNow(running);

  const start = useCallback(() => {
    // Synchronous, inside the click: Chrome only honours an AudioContext resume within the gesture.
    // A failure (no Web Audio) is not fatal: play-sound then answers blocked or error.
    player.unlock().catch(() => {});
    // Real failures arrive as the session's "error" state; a rejection after Stop is not one.
    session.start(camera).catch(() => {});
  }, [session, camera, player]);

  const errorText = st.state === "error" ? (st.err ?? "unknown error") : null;
  const ping = session.lastPingAt();
  const ago = ping == null ? null : Math.max(0, Math.round((now - ping) / 1000));

  return (
    <div className={`node${running ? " node-running" : ""}`}>
      {night.dimmed && (
        <div className="night-light" role="button" tabIndex={0} aria-label="Wake the screen" onClick={night.wake} onKeyDown={night.wake}>
          <Mark size={48} className="night-mark" />
          <span>{`Watching the ${(info.room || info.name).toLowerCase()} · tap to wake`}</span>
        </div>
      )}
      <div className="node-head">
        <h1>{info.room || info.name}</h1>
        {info.room && <p className="muted">{info.name}</p>}
      </div>
      <fieldset className="segmented" disabled={running}>
        <legend className="sr-only">Camera</legend>
        <label><input type="radio" name="camera" checked={camera === "rear"} onChange={() => setCamera("rear")} /> Rear</label>
        <label><input type="radio" name="camera" checked={camera === "front"} onChange={() => setCamera("front")} /> Front</label>
      </fieldset>
      {running ? (
        <>
          <div className={`node-preview${st.state === "live" ? " awake" : ""}`}>
            <video ref={video} autoPlay muted playsInline />
          </div>
          <p className="node-status" role="status">
            <span className={`pill node-${st.state}`}>
              {st.state === "live" && <span className="node-dot" aria-hidden="true" />}
              {STATUS[st.state]}
            </span>
          </p>
          {st.state === "cant-connect" && <p className="small">{CANT_CONNECT_HINT}</p>}
          <ul className="node-meta">
            <li>
              {wake.state === "on"
                ? "Screen stays on"
                : wake.state === "unsupported" || wake.state === "denied"
                  ? "Screen may turn off: keep this page open"
                  : "Keeping screen on…"}
            </li>
            {ago != null && <li className="tabular">Last ping {ago} s ago</li>}
            {played && (
              <li>
                Played {played.sound} · {new Date(played.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </li>
            )}
          </ul>
          <button type="button" className="block" onClick={() => void session.stop()}>Stop</button>
        </>
      ) : (
        <>
          {st.state === "taken-over" && <p className="banner warn" role="status">{STATUS["taken-over"]}</p>}
          {errorText != null && <p className="banner error" role="alert">Something went wrong: {errorText}</p>}
          <button type="button" className="primary block" onClick={start}>Start</button>
        </>
      )}
    </div>
  );
}
