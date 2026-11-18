import { describe, expect, it, vi } from "vitest";
import type { Source } from "../rules/model";
import { createLocalSource, scanDevices } from "./local";

class FakeTrack extends EventTarget {
  stopped = false;
  constructor(readonly kind: "video" | "audio") {
    super();
  }
  stop() {
    this.stopped = true;
  }
}

function fakeStream(tracks: FakeTrack[]): MediaStream {
  return { getTracks: () => tracks } as unknown as MediaStream;
}

function fakeDevices(labelled: boolean) {
  const devices = (withLabels: boolean) =>
    [
      { kind: "videoinput", deviceId: "cam1", label: withLabels ? "Integrated Camera" : "" },
      { kind: "audioinput", deviceId: "mic1", label: withLabels ? "Built-in Mic" : "" },
      { kind: "audiooutput", deviceId: "spk", label: "" },
    ] as MediaDeviceInfo[];
  let granted = labelled;
  const tracks: FakeTrack[] = [];
  const md = {
    enumerateDevices: vi.fn(async () => devices(granted)),
    getUserMedia: vi.fn(async (c: MediaStreamConstraints) => {
      granted = true;
      const t: FakeTrack[] = [];
      if (c.video) t.push(new FakeTrack("video"));
      if (c.audio) t.push(new FakeTrack("audio"));
      tracks.push(...t);
      return fakeStream(t);
    }),
  };
  return { md: md as unknown as MediaDevices & typeof md, tracks };
}

const doc: Source = { id: "s1", name: "Living room cam", room: "Living room", kind: "local", modalities: ["video", "audio"] };

describe("scanDevices", () => {
  it("asks for permission once when labels are hidden, then lists cameras and mics", async () => {
    const { md, tracks } = fakeDevices(false);
    expect(await scanDevices(md)).toEqual({
      cameras: [{ deviceId: "cam1", label: "Integrated Camera" }],
      mics: [{ deviceId: "mic1", label: "Built-in Mic" }],
    });
    expect(md.getUserMedia).toHaveBeenCalledTimes(1);
    expect(tracks.every((t) => t.stopped)).toBe(true);
  });

  it("does not prompt when labels are already visible", async () => {
    const { md } = fakeDevices(true);
    await scanDevices(md);
    expect(md.getUserMedia).not.toHaveBeenCalled();
  });
});

describe("createLocalSource", () => {
  it("needs input when this hub has no binding, and never opens a device", async () => {
    const { md } = fakeDevices(true);
    const s = createLocalSource(doc, undefined, md);
    expect(s.status()).toBe("needs-input");
    await expect(s.start()).rejects.toThrow("not on this device");
    expect(md.getUserMedia).not.toHaveBeenCalled();
  });

  it("opens the bound devices with raw audio", async () => {
    const { md } = fakeDevices(true);
    const s = createLocalSource(doc, { videoDeviceId: "cam1", audioDeviceId: "mic1" }, md);
    await s.start();
    expect(md.getUserMedia).toHaveBeenCalledWith({
      video: { deviceId: { exact: "cam1" }, width: { max: 1280 }, height: { max: 720 } },
      audio: { deviceId: { exact: "mic1" }, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    expect(s.status()).toBe("live");
  });

  it("reports ended when a track ends (unplugged)", async () => {
    const { md, tracks } = fakeDevices(true);
    const s = createLocalSource(doc, { videoDeviceId: "cam1" }, md);
    const seen: string[] = [];
    s.onStatus((st) => seen.push(st));
    await s.start();
    tracks[0].dispatchEvent(new Event("ended"));
    expect(s.status()).toBe("ended");
    expect(seen).toContain("ended");
  });
});

describe("StreamSource lifecycle (review fixes)", () => {
  it("stop() during start releases the device and rejects the start", async () => {
    let resolve!: (s: MediaStream) => void;
    const md = {
      enumerateDevices: async () => [],
      getUserMedia: vi.fn(() => new Promise<MediaStream>((r) => (resolve = r))),
    } as unknown as MediaDevices;
    const s = createLocalSource(doc, { videoDeviceId: "cam1" }, md);
    const started = s.start();
    s.stop();
    const t = new FakeTrack("video");
    resolve(fakeStream([t]));
    await expect(started).rejects.toThrow(/stopped/);
    expect(t.stopped).toBe(true);
    expect(s.status()).toBe("idle");
  });

  it("a track ending stops the source's other tracks too", async () => {
    const { md, tracks } = fakeDevices(true);
    const s = createLocalSource(doc, { videoDeviceId: "cam1", audioDeviceId: "mic1" }, md);
    await s.start();
    tracks[0].dispatchEvent(new Event("ended"));
    expect(tracks[1].stopped).toBe(true);
  });
});
