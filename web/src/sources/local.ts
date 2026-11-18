import type { Source } from "../rules/model";
import { StreamSource, UnavailableSource } from "./base";
import type { LiveSource, SourceBinding } from "./types";

export type DeviceOption = { deviceId: string; label: string };

const md = (): MediaDevices => navigator.mediaDevices;

/** Lists cameras and mics. Labels stay hidden until permission is granted, so ask once if needed. */
export async function scanDevices(mediaDevices: MediaDevices = md()): Promise<{ cameras: DeviceOption[]; mics: DeviceOption[] }> {
  let list = await mediaDevices.enumerateDevices();
  const inputs = (l: MediaDeviceInfo[]) => l.filter((d) => d.kind === "videoinput" || d.kind === "audioinput");
  if (inputs(list).some((d) => !d.label)) {
    let stream: MediaStream | null = null;
    for (const c of [{ video: true, audio: true }, { audio: true }, { video: true }]) {
      try {
        stream = await mediaDevices.getUserMedia(c);
        break;
      } catch {
        // try a narrower request (no camera, or no mic)
      }
    }
    stream?.getTracks().forEach((t) => t.stop());
    list = await mediaDevices.enumerateDevices();
  }
  const pick = (kind: MediaDeviceKind, word: string) =>
    list.filter((d) => d.kind === kind).map((d, i) => ({ deviceId: d.deviceId, label: d.label || `${word} ${i + 1}` }));
  return { cameras: pick("videoinput", "Camera"), mics: pick("audioinput", "Mic") };
}

class LocalSource extends StreamSource {
  constructor(
    doc: Source,
    private readonly binding: SourceBinding,
    private readonly mediaDevices: MediaDevices,
  ) {
    super(doc);
  }

  protected open(): Promise<MediaStream> {
    const { videoDeviceId, audioDeviceId } = this.binding;
    return this.mediaDevices.getUserMedia({
      video: videoDeviceId ? { deviceId: { exact: videoDeviceId }, width: { max: 1280 }, height: { max: 720 } } : false,
      // Processing distorts the level and beep detectors.
      audio: audioDeviceId
        ? { deviceId: { exact: audioDeviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        : false,
    });
  }
}

export function createLocalSource(doc: Source, binding: SourceBinding | undefined, mediaDevices?: MediaDevices): LiveSource {
  if (!binding?.videoDeviceId && !binding?.audioDeviceId) return new UnavailableSource(doc);
  return new LocalSource(doc, binding, mediaDevices ?? md());
}
