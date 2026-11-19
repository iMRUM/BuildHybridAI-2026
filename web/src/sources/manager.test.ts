import { describe, expect, it, vi } from "vitest";
import type { Source } from "../rules/model";
import { loadBindings } from "./bindings";
import { SourceManager, type SourcesRepo } from "./manager";
import type { LiveSource } from "./types";

function memRepo(initial: Source[] = []): SourcesRepo & { docs: Map<string, Omit<Source, "id">> } {
  const docs = new Map(initial.map(({ id, ...d }) => [id, d]));
  let n = 0;
  return {
    docs,
    list: async () => [...docs].map(([id, d]) => ({ id, ...d })),
    save: async ({ id, ...d }) => {
      const key = id ?? `new${++n}`;
      docs.set(key, d);
      return key;
    },
    remove: async (id) => void docs.delete(id),
  };
}

function memStorage(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as Storage;
}

describe("SourceManager", () => {
  it("adds a camera-only local source with its binding", async () => {
    const repo = memRepo();
    const storage = memStorage();
    const m = new SourceManager(repo, { storage });
    const s = await m.addLocal({ name: "Kitchen cam", room: "Kitchen", videoDeviceId: "cam1" });
    expect(repo.docs.get(s.id)).toEqual({ name: "Kitchen cam", room: "Kitchen", kind: "local", modalities: ["video"] });
    expect(loadBindings(storage)[s.id]).toEqual({ videoDeviceId: "cam1" });
    expect(m.list().map((x) => x.id)).toEqual([s.id]);
  });

  it("refuses a local source with neither camera nor mic", async () => {
    const m = new SourceManager(memRepo(), { storage: memStorage() });
    await expect(m.addLocal({ name: "x", room: "y" })).rejects.toThrow("pick a camera or a mic");
  });

  it("loads docs without a binding here as needs-input, and unknown kinds until registered", async () => {
    const repo = memRepo([
      { id: "a", name: "Cam", room: "Hall", kind: "local", modalities: ["video"] },
      { id: "b", name: "Phone", room: "Kitchen", kind: "webrtc", modalities: ["video"] },
    ]);
    const m = new SourceManager(repo, { storage: memStorage() });
    const loaded = await m.load();
    expect(loaded.map((s) => s.status())).toEqual(["needs-input", "needs-input"]);

    const fake = { id: "b", status: () => "idle" } as unknown as LiveSource;
    const factory = vi.fn(() => fake);
    m.registerKind("webrtc", factory);
    expect((await m.load())[1]).toBe(fake);
  });

  it("addWebRtc saves a video+audio webrtc doc and builds it via the registered factory", async () => {
    const repo = memRepo();
    const m = new SourceManager(repo, { storage: memStorage() });
    const fake = { id: "x", status: () => "idle" } as unknown as LiveSource;
    const factory = vi.fn(() => fake);
    m.registerKind("webrtc", factory);
    const s = await m.addWebRtc({ name: "Kitchen phone", room: "Kitchen" });
    expect(s).toBe(fake);
    const [id] = [...repo.docs.keys()];
    expect(repo.docs.get(id)).toEqual({ name: "Kitchen phone", room: "Kitchen", kind: "webrtc", modalities: ["video", "audio"] });
    expect(factory).toHaveBeenCalledWith({ id, name: "Kitchen phone", room: "Kitchen", kind: "webrtc", modalities: ["video", "audio"] }, {});
    expect(m.list()).toEqual([fake]);
  });

  it("remove stops the source and deletes the doc and binding", async () => {
    const repo = memRepo();
    const storage = memStorage();
    const m = new SourceManager(repo, { storage });
    const s = await m.addLocal({ name: "Mic", room: "Hall", audioDeviceId: "mic1" });
    const stop = vi.spyOn(s, "stop");
    await m.remove(s.id);
    expect(stop).toHaveBeenCalled();
    expect(repo.docs.has(s.id)).toBe(false);
    expect(loadBindings(storage)[s.id]).toBeUndefined();
    expect(m.list()).toEqual([]);
  });

  it("remove tells the repo the source's kind (a phone's signaling docs go with it)", async () => {
    const repo = memRepo();
    const removeSpy = vi.spyOn(repo, "remove");
    const m = new SourceManager(repo, { factories: { webrtc: (doc) => ({ ...doc, status: () => "idle", start: vi.fn(), stop: vi.fn(), onStatus: () => () => {} }) as unknown as LiveSource } });
    const s = await m.addWebRtc({ name: "Porch phone", room: "Porch" });
    await m.remove(s.id);
    expect(removeSpy).toHaveBeenCalledWith(s.id, "webrtc");
  });

  it("adds an RTSP camera with only name, room and kind in the shared doc", async () => {
    const repo = memRepo();
    const storage = memStorage();
    const m = new SourceManager(repo, { storage });
    const s = await m.addRtsp({ name: "Porch cam", room: "Porch", go2rtcUrl: " http://localhost:1984 ", stream: " fakecam ", audio: true });
    expect(repo.docs.get(s.id)).toEqual({ name: "Porch cam", room: "Porch", kind: "rtsp", modalities: ["video", "audio"] });
    expect(loadBindings(storage)[s.id]).toEqual({ go2rtcUrl: "http://localhost:1984", go2rtcStream: "fakecam" });
    const v = await m.addRtsp({ name: "Yard", room: "Yard", go2rtcUrl: "http://localhost:1984", stream: "yard", audio: false });
    expect(repo.docs.get(v.id)?.modalities).toEqual(["video"]);
  });

  it("refuses an RTSP camera without an address or stream name", async () => {
    const m = new SourceManager(memRepo(), { storage: memStorage() });
    await expect(m.addRtsp({ name: "x", room: "y", go2rtcUrl: "http://localhost:1984", stream: "  ", audio: true })).rejects.toThrow(
      "give the go2rtc address and stream name",
    );
    await expect(m.addRtsp({ name: "x", room: "y", go2rtcUrl: "", stream: "fakecam", audio: true })).rejects.toThrow(
      "give the go2rtc address and stream name",
    );
  });

  it("loads a bound RTSP doc as a ready source", async () => {
    const storage = memStorage();
    const m1 = new SourceManager(memRepo(), { storage });
    const s = await m1.addRtsp({ name: "Porch cam", room: "Porch", go2rtcUrl: "http://localhost:1984", stream: "fakecam", audio: true });
    const repo = memRepo([{ id: s.id, name: "Porch cam", room: "Porch", kind: "rtsp", modalities: ["video", "audio"] }]);
    const loaded = await new SourceManager(repo, { storage }).load();
    expect(loaded[0].status()).toBe("idle");
  });
});
