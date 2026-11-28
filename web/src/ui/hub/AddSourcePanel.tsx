import { useEffect, useState, type FormEvent } from "react";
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

type Kind = "laptop" | "phone" | "video" | "stream";

const KINDS: { kind: Kind; label: string; hint: string }[] = [
  { kind: "laptop", label: "This laptop's camera", hint: "Camera and mic on this laptop" },
  { kind: "phone", label: "A phone", hint: "Scan a code with the phone" },
  { kind: "video", label: "A video", hint: "A file or a link, played as a camera" },
  { kind: "stream", label: "A network camera", hint: "An IP camera's stream (RTSP, RTMP or HLS)" },
];

/**
 * Add a camera (P78, decision 4): first "What are you adding?" — this laptop's camera, a phone, a
 * looping video (file or link), or a stream (direct URL or via go2rtc) — then Name, Room and only that
 * kind's fields. A phone then shows its pairing QR (decision 8a). It all stays in the hub's camera area.
 */
export function AddSourcePanel({ manager, scan = scanDevices, hid, canPairPhone, toDataUrl, mintCode, statusOf, onAdded, onError, onClose }: Props) {
  const [kind, setKind] = useState<Kind | null>(null);
  const phone = kind === "phone";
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
      if (kind === "stream") {
        if (streamUrl.trim() && stream.trim()) throw new Error("enter a stream URL or a relay stream name, not both");
        if (streamUrl.trim()) await manager.addStream({ name, room, url: streamUrl, audio, go2rtcUrl });
        else if (stream.trim()) await manager.addRtsp({ name, room, go2rtcUrl, stream, audio });
        else throw new Error("enter a stream URL");
      } else if (kind === "video") {
        if (!file && !url.trim()) throw new Error("choose a video file or paste a link");
        await manager.addFile({ name, room, file: file ?? undefined, url: url || undefined });
      } else await manager.addLocal({ name, room, videoDeviceId: cam || undefined, audioDeviceId: mic || undefined });
      onAdded();
      onClose();
    } catch (err) {
      console.warn("add source failed", err);
      onError(`Couldn't add the camera: ${err instanceof Error ? err.message : "something went wrong"}.`);
    } finally {
      setBusy(false);
    }
  };

  // This laptop's camera lists its devices on entry: no "Scan devices" click.
  useEffect(() => {
    if (kind !== "laptop") return;
    let live = true;
    scan().then(
      (d) => live && setDevices(d),
      (e: unknown) => {
        console.warn("device scan failed", e);
        if (live) onError("Couldn't list this laptop's cameras. Allow camera access for this site in Chrome, then try again.");
      },
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scan once per entry
  }, [kind]);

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
    const connected = statusOf?.(pairing.id) === "live";
    return (
      <div className="add-source card" role="group" aria-label="Pair a phone">
        <h3 className="add-title">{`Pair a phone: ${room || name}`}</h3>
        <PairPhoneQr url={pairing.url} toDataUrl={toDataUrl} {...(mintCode !== undefined && { mintCode })} />
        <div className="add-row">
          {connected ? (
            <span className="badge where-badge where-device">Phone connected — watching</span>
          ) : (
            <span className="muted">Waiting for the phone…</span>
          )}
          <span className="spacer" />
          <button type="button" className={connected ? "primary" : undefined} onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    );
  }

  if (!kind) {
    return (
      <div className="add-source card" role="group" aria-label="Add a camera">
        <h3 className="add-title">What are you adding?</h3>
        <div className="add-kinds">
          {KINDS.map((k) => (
            <button
              key={k.kind}
              type="button"
              className="add-kind"
              disabled={k.kind === "phone" && !canPairPhone}
              onClick={() => setKind(k.kind)}
            >
              <strong>{k.label}</strong>
              <span className="muted small">{k.hint}</span>
            </button>
          ))}
        </div>
        {!canPairPhone && <p className="muted small">Sign in with Google to pair a phone.</p>}
        <div className="add-row">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  const chosen = KINDS.find((k) => k.kind === kind)!;
  return (
    <form className="add-source card" onSubmit={submit} aria-label="Add a source">
      <h3 className="add-title">{chosen.label}</h3>
      <div className="add-row">
        <label>
          Name <input name="sourceName" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} placeholder="Kitchen cam…" />
        </label>
        <label>
          Room <input name="room" autoComplete="off" value={room} onChange={(e) => setRoom(e.target.value)} required maxLength={40} placeholder="Kitchen…" />
        </label>
      </div>
      {kind === "laptop" && (
        <div className="add-row">
          {select("Camera", cam, setCam, devices?.cameras ?? [])}
          {select("Mic", mic, setMic, devices?.mics ?? [])}
        </div>
      )}
      {kind === "video" && (
        <>
          <div className="add-row">
            <label>
              A video file <input type="file" accept="video/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            <label>
              or a link <input name="videoUrl" type="url" inputMode="url" spellCheck={false} autoComplete="off" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Link to an .mp4…" />
            </label>
          </div>
          <p className="muted small">The video plays on a loop and is checked like a live camera.</p>
        </>
      )}
      {kind === "stream" && (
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
          <details className="add-relay small">
            <summary>Relay settings</summary>
            <p className="muted">
              Browsers can't open RTSP or RTMP themselves, so the stream plays through a small relay running on this laptop
              (<span translate="no">go2rtc</span>). Leave these as they are unless you set the relay up differently.
            </p>
            <div className="add-row muted">
              <label>
                Relay address <input name="go2rtcUrl" type="url" inputMode="url" spellCheck={false} autoComplete="off" value={go2rtcUrl} onChange={(e) => setGo2rtcUrl(e.target.value)} />
              </label>
              <label>
                Relay stream name <input name="stream" spellCheck={false} autoComplete="off" value={stream} onChange={(e) => setStream(e.target.value)} placeholder="fakecam…" />
              </label>
            </div>
          </details>
        </>
      )}
      <div className="add-row">
        <button type="submit" className="primary" disabled={busy}>
          Add camera
        </button>
        <button type="button" onClick={() => setKind(null)}>
          Back
        </button>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}
