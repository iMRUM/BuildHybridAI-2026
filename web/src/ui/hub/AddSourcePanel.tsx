import { useState, type FormEvent } from "react";
import { scanDevices, type DeviceOption } from "../../sources/local";
import type { HubSourceManager } from "./useHubSources";

type Props = {
  manager: HubSourceManager;
  scan?: typeof scanDevices;
  onAdded(): void;
  onError(msg: string): void;
  onClose(): void;
};

/** Add a camera / mic on this laptop, a looping video file or URL, or an RTSP camera relayed by go2rtc. */
export function AddSourcePanel({ manager, scan = scanDevices, onAdded, onError, onClose }: Props) {
  const [devices, setDevices] = useState<{ cameras: DeviceOption[]; mics: DeviceOption[] } | null>(null);
  const [name, setName] = useState("");
  const [room, setRoom] = useState("");
  const [cam, setCam] = useState("");
  const [mic, setMic] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [go2rtcUrl, setGo2rtcUrl] = useState("http://localhost:1984");
  const [stream, setStream] = useState("");
  const [audio, setAudio] = useState(true);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (stream.trim()) await manager.addRtsp({ name, room, go2rtcUrl, stream, audio });
      else if (file || url) await manager.addFile({ name, room, file: file ?? undefined, url: url || undefined });
      else await manager.addLocal({ name, room, videoDeviceId: cam || undefined, audioDeviceId: mic || undefined });
      onAdded();
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const select = (label: string, value: string, set: (v: string) => void, opts: DeviceOption[]) => (
    <label>
      {label}
      <select value={value} onChange={(e) => set(e.target.value)} disabled={!devices}>
        <option value="">none</option>
        {opts.map((d) => (
          <option key={d.deviceId} value={d.deviceId}>
            {d.label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <form className="add-source card" onSubmit={submit} aria-label="Add a source">
      <div className="add-row">
        <label>
          Name <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} placeholder="Kitchen cam" />
        </label>
        <label>
          Room <input value={room} onChange={(e) => setRoom(e.target.value)} required maxLength={40} placeholder="Kitchen" />
        </label>
      </div>
      <div className="add-row">
        <button type="button" onClick={() => scan().then(setDevices, (e: unknown) => onError(String(e)))}>
          Scan devices
        </button>
        {select("Camera", cam, setCam, devices?.cameras ?? [])}
        {select("Mic", mic, setMic, devices?.mics ?? [])}
      </div>
      <div className="add-row">
        <label>
          or a video file <input type="file" accept="video/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <label>
          or a video URL <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/clip.mp4" />
        </label>
      </div>
      <div className="add-row">
        <span>or an RTSP camera via go2rtc</span>
        <label>
          go2rtc address <input value={go2rtcUrl} onChange={(e) => setGo2rtcUrl(e.target.value)} />
        </label>
        <label>
          Stream name <input value={stream} onChange={(e) => setStream(e.target.value)} placeholder="fakecam" />
        </label>
        <label>
          <input type="checkbox" checked={audio} onChange={(e) => setAudio(e.target.checked)} /> Has audio
        </label>
      </div>
      <div className="add-row">
        <button type="submit" className="primary" disabled={busy}>
          Add source
        </button>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}
