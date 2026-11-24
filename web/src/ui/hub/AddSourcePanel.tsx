import { useState, type FormEvent } from "react";
import { scanDevices, type DeviceOption } from "../../sources/local";
import type { LiveSourceStatus } from "../../sources/types";
import { joinOrigin, joinUrl } from "../../sources/webrtc/pairing";
import { PairPhoneQr } from "./PairPhoneQr";
import type { MintSignInCode } from "./useSignInCode";
import type { HubSourceManager } from "./useHubSources";

type Props = {
  manager: HubSourceManager;
  scan?: typeof scanDevices;
  hid: string;
  canPairPhone: boolean;
  toDataUrl?: (text: string) => Promise<string>;
  /** P54: the QR's sign-in code minter (tests pass null). */
  mintCode?: MintSignInCode | null;
  /** The hub's status for a source, so the pairing panel can say when the phone is connected. */
  statusOf?: (id: string) => LiveSourceStatus | undefined;
  onAdded(): void;
  onError(msg: string): void;
  onClose(): void;
};

/** Add a camera / mic on this laptop, any stream URL (direct or via go2rtc), a looping video file or URL, or pair a phone camera. */
export function AddSourcePanel({ manager, scan = scanDevices, hid, canPairPhone, toDataUrl, mintCode, statusOf, onAdded, onError, onClose }: Props) {
  const [phone, setPhone] = useState(false);
  const [pairing, setPairing] = useState<{ id: string; url: string } | null>(null);
  const [devices, setDevices] = useState<{ cameras: DeviceOption[]; mics: DeviceOption[] } | null>(null);
  const [name, setName] = useState("");
  const [room, setRoom] = useState("");
  const [cam, setCam] = useState("");
  const [mic, setMic] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [go2rtcUrl, setGo2rtcUrl] = useState("http://localhost:1984");
  const [stream, setStream] = useState("");
  const [streamUrl, setStreamUrl] = useState("");
  const [audio, setAudio] = useState(true);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (phone) {
        const added = await manager.addWebRtc({ name, room });
        onAdded();
        setPairing({ id: added.id, url: joinUrl(joinOrigin(), { hid, sourceId: added.id }) });
        return;
      }
      const picked = [streamUrl.trim(), stream.trim(), file || url.trim()].filter(Boolean).length;
      if (picked > 1) throw new Error("use one of: stream URL, go2rtc stream name, or video file/URL");
      if (streamUrl.trim()) await manager.addStream({ name, room, url: streamUrl, audio, go2rtcUrl });
      else if (stream.trim()) await manager.addRtsp({ name, room, go2rtcUrl, stream, audio });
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
      <select name="device" autoComplete="off" value={value} onChange={(e) => set(e.target.value)} disabled={!devices}>
        <option value="">none</option>
        {opts.map((d) => (
          <option key={d.deviceId} value={d.deviceId}>
            {d.label}
          </option>
        ))}
      </select>
    </label>
  );

  if (pairing) {
    return (
      <div className="add-source card" role="group" aria-label="Pair a phone">
        <PairPhoneQr url={pairing.url} toDataUrl={toDataUrl} {...(mintCode !== undefined && { mintCode })} />
        {statusOf?.(pairing.id) === "live" ? <p>Phone connected</p> : <p className="muted">Waiting for phone…</p>}
        <div className="add-row">
          <button type="button" className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className="add-source card" onSubmit={submit} aria-label="Add a source">
      <div className="add-row">
        <label>
          Name <input name="sourceName" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} placeholder="Kitchen cam…" />
        </label>
        <label>
          Room <input name="room" autoComplete="off" value={room} onChange={(e) => setRoom(e.target.value)} required maxLength={40} placeholder="Kitchen…" />
        </label>
      </div>
      <div className="add-row" role="radiogroup" aria-label="Kind of source">
        <label className="add-choice">
          <input type="radio" name="kind" checked={!phone} onChange={() => setPhone(false)} /> This laptop or a video
        </label>
        <label className="add-choice">
          <input type="radio" name="kind" checked={phone} disabled={!canPairPhone} onChange={() => setPhone(true)} /> Phone camera
        </label>
        {!canPairPhone && <span className="muted small">Sign in with Google to pair a phone</span>}
      </div>
      {!phone && (
        <>
          <div className="add-row">
            <label>
              Stream URL{" "}
              <input
                name="streamUrl"
                type="text"
                inputMode="url"
                spellCheck={false}
                autoComplete="off"
                value={streamUrl}
                onChange={(e) => setStreamUrl(e.target.value)}
                placeholder="rtsp://, rtmp:// or https://….m3u8…"
              />
            </label>
            <label>
              <input type="checkbox" checked={audio} onChange={(e) => setAudio(e.target.checked)} /> Has audio
            </label>
          </div>
          <div className="add-row small muted">
            <label>
              go2rtc address <input name="go2rtcUrl" type="url" inputMode="url" spellCheck={false} autoComplete="off" value={go2rtcUrl} onChange={(e) => setGo2rtcUrl(e.target.value)} />
            </label>
            <label>
              Stream name <input name="stream" spellCheck={false} autoComplete="off" value={stream} onChange={(e) => setStream(e.target.value)} placeholder="fakecam…" />
            </label>
            <span>go2rtc relays RTSP, RTMP and other streams; a stream name is one set up in go2rtc.local.yaml</span>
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
              or a video URL <input name="videoUrl" type="url" inputMode="url" spellCheck={false} autoComplete="off" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Link to an .mp4…" />
            </label>
          </div>
        </>
      )}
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
