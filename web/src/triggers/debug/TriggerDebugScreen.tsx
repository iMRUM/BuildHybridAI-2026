import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useAuth } from "../../auth/AuthProvider";
import { db } from "../../firebase/app";
import { useHousehold } from "../../household/useHousehold";
import { HouseholdError } from "../../household/HouseholdError";
import { scanDevices, type DeviceOption } from "../../sources/local";
import { firestoreSourcesRepo, SourceManager } from "../../sources/manager";
import type { LiveSource, LiveSourceStatus } from "../../sources/types";
import { startPipeline, type Pipeline } from "../pipeline";

type Props = { manager?: SourceManager; scan?: typeof scanDevices; start?: typeof startPipeline };

const LOG_MAX = 20;
const time = (at: number) => new Date(at).toLocaleTimeString();

/** Developer page: add sources and watch the triggers fire (P07 Done-when). P09/P15 build the real UI. */
export function TriggerDebugScreen(props: Props) {
  if (props.manager) return <DebugBody {...props} manager={props.manager} />;
  return <WithHousehold {...props} />;
}

function WithHousehold(props: Props) {
  const { user } = useAuth();
  const household = useHousehold(user);
  const manager = useMemo(() => (user ? new SourceManager(firestoreSourcesRepo(db, user.uid)) : null), [user]);
  if (household.status === "error") return <HouseholdError state={household} />;
  if (household.status !== "ready" || !manager) return <p className="muted">Loading household…</p>;
  return <DebugBody {...props} manager={manager} />;
}

function useHidden(): boolean {
  const [hidden, setHidden] = useState(() => typeof document !== "undefined" && document.hidden);
  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  return hidden;
}

function DebugBody({ manager, scan = scanDevices, start = startPipeline }: Props & { manager: SourceManager }) {
  const [sources, setSources] = useState<LiveSource[]>([]);
  const [error, setError] = useState<string | null>(null);
  const hidden = useHidden();

  useEffect(() => {
    manager.load().then(setSources, (e: unknown) => setError(String(e)));
    return () => manager.list().forEach((s) => s.stop()); // leaving the page releases cameras and mics
  }, [manager]);

  const refresh = () => setSources(manager.list());

  return (
    <>
      <h1>Triggers (debug)</h1>
      {hidden && <p className="error">Hub tab hidden: video checks slow down</p>}
      {error && <p className="error">{error}</p>}
      <AddSource manager={manager} scan={scan} onAdded={refresh} onError={setError} />
      {sources.length === 0 && <p className="muted">No sources yet.</p>}
      {sources.map((s) => (
        <SourceCard
          key={s.id}
          source={s}
          start={start}
          onRemove={async () => {
            await manager.remove(s.id);
            refresh();
          }}
          onFile={(f) => {
            manager.provideFile(s.id, f);
            refresh();
          }}
        />
      ))}
    </>
  );
}

function AddSource({
  manager,
  scan,
  onAdded,
  onError,
}: {
  manager: SourceManager;
  scan: typeof scanDevices;
  onAdded: () => void;
  onError: (e: string) => void;
}) {
  const [devices, setDevices] = useState<{ cameras: DeviceOption[]; mics: DeviceOption[] }>({ cameras: [], mics: [] });
  const [name, setName] = useState("");
  const [room, setRoom] = useState("");
  const [cam, setCam] = useState("");
  const [mic, setMic] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (file || url) await manager.addFile({ name, room, file: file ?? undefined, url: url || undefined });
      else await manager.addLocal({ name, room, videoDeviceId: cam || undefined, audioDeviceId: mic || undefined });
      setName("");
      setFile(null);
      setUrl("");
      onAdded();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <form onSubmit={submit} className="card">
      <button type="button" onClick={() => scan().then(setDevices, (e: unknown) => onError(String(e)))}>
        Scan devices
      </button>
      <label>
        Name <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
      </label>
      <label>
        Room <input value={room} onChange={(e) => setRoom(e.target.value)} required maxLength={40} />
      </label>
      <label>
        Camera
        <select value={cam} onChange={(e) => setCam(e.target.value)}>
          <option value="">none</option>
          {devices.cameras.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Mic
        <select value={mic} onChange={(e) => setMic(e.target.value)}>
          <option value="">none</option>
          {devices.mics.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        or video file <input type="file" accept="video/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <label>
        or video URL <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/clip.mp4" />
      </label>
      <button type="submit">Add source</button>
    </form>
  );
}

type FrameRow = { key: number; at: number; reason: string; fraction: number | null; thumb: string; frames: number };
type AudioRow = { key: number; at: number; reason: string; pattern: string | null; clip: () => Promise<Blob> };

function pushCapped<T extends { thumb?: string }>(rows: T[], row: T): T[] {
  const next = [row, ...rows];
  for (const old of next.slice(LOG_MAX)) if (old.thumb) URL.revokeObjectURL(old.thumb);
  return next.slice(0, LOG_MAX);
}

function SourceCard({
  source,
  start,
  onRemove,
  onFile,
}: {
  source: LiveSource;
  start: typeof startPipeline;
  onRemove: () => void;
  onFile: (f: File) => void;
}) {
  const [status, setStatus] = useState<LiveSourceStatus>(source.status());
  const [err, setErr] = useState<string | null>(null);
  const [motion, setMotion] = useState<{ fraction: number; hb: number } | null>(null);
  const [level, setLevel] = useState<{ level: number; floor: number } | null>(null);
  const [frames, setFrames] = useState<FrameRow[]>([]);
  const [sounds, setSounds] = useState<AudioRow[]>([]);
  const pipeline = useRef<Pipeline | null>(null);
  const [running, setRunning] = useState(false);
  const starting = useRef(false);
  const mounted = useRef(true);
  const preview = useRef<HTMLVideoElement>(null);
  const seq = useRef(0);

  useEffect(() => source.onStatus((s, e) => (setStatus(s), setErr(e ?? null))), [source]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pipeline.current?.stop();
      pipeline.current = null;
      source.stop();
    };
  }, [source]);

  const run = async () => {
    if (starting.current || pipeline.current) return;
    starting.current = true;
    try {
      const p = await start(source);
      if (!mounted.current) {
        p.stop();
        return;
      }
      pipeline.current = p;
      setRunning(true);
      p.on("motion-score", (e) => setMotion({ fraction: e.fraction, hb: e.heartbeatInSec }));
      p.on("level", (e) => setLevel({ level: e.levelDbfs, floor: e.floorDbfs }));
      p.on("status", (e) => {
        setStatus(e.status);
        setErr(e.error ?? null);
        if (e.status === "ended" || e.status === "error") {
          pipeline.current = null;
          setRunning(false);
        }
      });
      p.on("frame-candidate", (e) =>
        setFrames((rows) =>
          pushCapped(rows, {
            key: seq.current++,
            at: e.at,
            reason: e.reason,
            fraction: e.changedFraction,
            thumb: URL.createObjectURL(e.jpeg),
            frames: e.recentFrames().length,
          }),
        ),
      );
      p.on("audio-event", (e) =>
        setSounds((rows) =>
          [{ key: seq.current++, at: e.at, reason: e.reason, pattern: e.alarmPattern, clip: e.clip }, ...rows].slice(0, LOG_MAX),
        ),
      );
      if (preview.current) {
        const stream = await source.start();
        if ("srcObject" in preview.current) preview.current.srcObject = stream;
      }
    } catch (e) {
      if (mounted.current) setErr(e instanceof Error ? e.message : String(e));
    } finally {
      starting.current = false;
    }
  };

  const halt = () => {
    pipeline.current?.stop();
    pipeline.current = null;
    setRunning(false);
    source.stop();
    if (preview.current) preview.current.srcObject = null;
  };

  const play = async (clip: () => Promise<Blob>) => {
    try {
      const url = URL.createObjectURL(await clip());
      const a = new Audio(url);
      a.onended = () => URL.revokeObjectURL(url);
      await a.play();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="card">
      <h2>
        {source.name} · {source.room} · {status}
      </h2>
      {err && <p className="error">{err}</p>}
      <div>
        {running ? <button onClick={halt}>Stop</button> : <button onClick={() => void run()}>Start</button>}
        <button onClick={() => void pipeline.current?.forceHeartbeat()} disabled={!running}>
          Force heartbeat
        </button>
        <button onClick={onRemove}>Remove</button>
        {status === "needs-input" && source.kind === "file" && (
          <label>
            Pick the file again{" "}
            <input type="file" accept="video/*" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
        )}
      </div>
      {source.modalities.includes("video") && (
        <div>
          <video ref={preview} autoPlay muted playsInline width={320} />
          <p>
            motion {motion ? motion.fraction.toFixed(3) : "–"} <meter min={0} max={0.1} value={motion?.fraction ?? 0} /> heartbeat in{" "}
            {motion?.hb ?? "–"} s
          </p>
          <ul>
            {frames.map((f) => (
              <li key={f.key}>
                {time(f.at)} {f.reason} {f.fraction !== null && `motion ${f.fraction.toFixed(3)}`}{" "}
                <img src={f.thumb} alt="" height={48} /> <span>{f.frames} frames</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {source.modalities.includes("audio") && (
        <div>
          <p>
            level {level ? level.level.toFixed(0) : "–"} dBFS, floor {level ? level.floor.toFixed(0) : "–"}{" "}
            <meter min={-90} max={0} value={level?.level ?? -90} />
          </p>
          <ul>
            {sounds.map((s) => (
              <li key={s.key}>
                {time(s.at)} {s.reason} {s.pattern && <strong>{s.pattern.toUpperCase()}</strong>}{" "}
                <button onClick={() => void play(s.clip)}>Play clip</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
