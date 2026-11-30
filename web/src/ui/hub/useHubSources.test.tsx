import { describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { LiveSource, LiveSourceStatus } from "../../sources/types";
import type { Pipeline } from "../../triggers/pipeline";
import type { HubRouter } from "./routerPort";
import { emptySnapshot } from "./routerPort";
import { useHubSources, type HubSourceManager } from "./useHubSources";

class FakeSource implements LiveSource {
  kind: LiveSource["kind"] = "local";
  readonly modalities: ("video" | "audio")[] = ["video"];
  readonly room = "Kitchen";
  private st: LiveSourceStatus;
  private ls = new Set<(s: LiveSourceStatus, e?: string) => void>();
  start = vi.fn(async () => {
    this.emit("live");
    return { id: `stream-${this.id}` } as unknown as MediaStream;
  });
  stop = vi.fn(() => {
    if (this.st !== "needs-input") this.emit("idle");
  });
  constructor(
    readonly id: string,
    readonly name = id,
    initial: LiveSourceStatus = "idle",
  ) {
    this.st = initial;
  }
  status() {
    return this.st;
  }
  onStatus(cb: (s: LiveSourceStatus, e?: string) => void) {
    this.ls.add(cb);
    return () => this.ls.delete(cb);
  }
  emit(s: LiveSourceStatus, e?: string) {
    this.st = s;
    this.ls.forEach((cb) => cb(s, e));
  }
}

function fakePipeline() {
  return { on: vi.fn(() => () => {}), stop: vi.fn(), stats: () => ({ candidates: 0, audioEvents: 0, throttled: false }), boost: vi.fn(), forceHeartbeat: vi.fn() } as unknown as Pipeline & {
    stop: ReturnType<typeof vi.fn>;
  };
}

function setup(sources: FakeSource[]) {
  let list = [...sources];
  const manager: HubSourceManager = {
    load: vi.fn(async () => list),
    list: () => list,
    addLocal: vi.fn(),
    addFile: vi.fn(),
    addWebRtc: vi.fn(),
    addRtsp: vi.fn(),
    addStream: vi.fn(),
    provideFile: vi.fn(),
    remove: vi.fn(async (id: string) => {
      list = list.filter((s) => s.id !== id);
    }),
  };
  const pipelines: ReturnType<typeof fakePipeline>[] = [];
  const start = vi.fn(async () => {
    const p = fakePipeline();
    pipelines.push(p);
    return p;
  });
  const router: HubRouter = {
    snapshot: () => emptySnapshot({ state: "available" }),
    subscribe: () => () => {},
    attach: vi.fn(),
    detach: vi.fn(),
    stop: vi.fn(),
  };
  return { manager, start, router, pipelines };
}

describe("useHubSources", () => {
  it("loads, starts and attaches live-capable sources; skips needs-input", async () => {
    const a = new FakeSource("a");
    const b = new FakeSource("b", "b", "needs-input");
    const { manager, start, router } = setup([a, b]);
    const { result } = renderHook(() => useHubSources(manager, router, start as never));
    await waitFor(() => expect(router.attach).toHaveBeenCalledTimes(1));
    expect(router.attach).toHaveBeenCalledWith("a", expect.anything(), a);
    expect(b.start).not.toHaveBeenCalled();
    expect(result.current.sources.map((v) => [v.source.id, v.status])).toEqual([
      ["a", "live"],
      ["b", "needs-input"],
    ]);
  });

  it("shows ended and retry restarts the same source object without reloading", async () => {
    const a = new FakeSource("a");
    const { manager, start, router, pipelines } = setup([a]);
    const { result } = renderHook(() => useHubSources(manager, router, start as never));
    await waitFor(() => expect(router.attach).toHaveBeenCalledTimes(1));
    act(() => a.emit("ended"));
    expect(result.current.sources[0].status).toBe("ended");
    await act(async () => result.current.retry("a"));
    await waitFor(() => expect(router.attach).toHaveBeenCalledTimes(2));
    expect(pipelines[0].stop).toHaveBeenCalled();
    expect(router.detach).toHaveBeenCalledWith("a");
    expect(a.stop).toHaveBeenCalled();
    expect(a.start).toHaveBeenCalledTimes(2);
    expect(manager.load).toHaveBeenCalledTimes(1);
    expect(result.current.sources[0].status).toBe("live");
  });

  /** Holds the source's next start() until the returned release() is called. */
  function holdNextStart(a: FakeSource): () => void {
    let release!: () => void;
    a.start.mockImplementationOnce(
      () =>
        new Promise<MediaStream>((r) => {
          release = () => r({ id: "s" } as unknown as MediaStream);
        }),
    );
    return () => release();
  }

  it("P93: retries during a restart merge into one more restart", async () => {
    const a = new FakeSource("a");
    const { manager, start, router } = setup([a]);
    const { result } = renderHook(() => useHubSources(manager, router, start as never));
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    const release = holdNextStart(a);
    act(() => result.current.retry("a"));
    await waitFor(() => expect(a.start).toHaveBeenCalledTimes(2));
    act(() => {
      result.current.retry("a");
      result.current.retry("a");
      result.current.retry("a");
    });
    await act(async () => release());
    await waitFor(() => expect(start).toHaveBeenCalledTimes(3));
    await new Promise((r) => setTimeout(r, 10));
    expect(start).toHaveBeenCalledTimes(3);
    expect(a.start).toHaveBeenCalledTimes(3);
  });

  it("P93: a shuffle during a restart of a file source restarts it again", async () => {
    const a = new FakeSource("a");
    a.kind = "file";
    const { manager, start, router } = setup([a]);
    const { result } = renderHook(() => useHubSources(manager, router, start as never));
    await waitFor(() => expect(router.attach).toHaveBeenCalledTimes(1));
    const release = holdNextStart(a);
    act(() => result.current.retry("a")); // the first shuffle
    await waitFor(() => expect(a.start).toHaveBeenCalledTimes(2));
    act(() => result.current.retry("a")); // a second shuffle (or an auto-advance) mid-restart
    await act(async () => release());
    await waitFor(() => expect(a.start).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(router.attach).toHaveBeenCalledTimes(3));
  });

  it("a pipeline resolving after its source was removed is stopped and never attached", async () => {
    const a = new FakeSource("a");
    const { manager, router } = setup([a]);
    let resolve!: (p: Pipeline) => void;
    const late = fakePipeline();
    const start = vi.fn(() => new Promise<Pipeline>((r) => (resolve = r)));
    const { result } = renderHook(() => useHubSources(manager, router, start as never));
    await waitFor(() => expect(start).toHaveBeenCalled());
    await act(async () => result.current.remove("a"));
    await act(async () => resolve(late));
    expect(late.stop).toHaveBeenCalled();
    expect(router.attach).not.toHaveBeenCalled();
    expect(result.current.sources).toHaveLength(0);
  });

  it("a pipeline that fails to start surfaces its error; a successful retry clears it", async () => {
    const a = new FakeSource("a");
    const { manager, router } = setup([a]);
    const start = vi
      .fn()
      .mockRejectedValueOnce(new Error("AudioContext failed"))
      .mockResolvedValue(fakePipeline());
    const { result } = renderHook(() => useHubSources(manager, router, start as never));
    await waitFor(() => expect(result.current.sources[0]?.error).toBe("AudioContext failed"));
    await act(async () => result.current.retry("a"));
    await waitFor(() => expect(router.attach).toHaveBeenCalled());
    expect(result.current.sources[0].error).toBeNull();
  });

  it("a load resolving after unmount adopts nothing", async () => {
    const a = new FakeSource("a");
    const { manager, start, router } = setup([a]);
    let resolve!: (l: LiveSource[]) => void;
    manager.load = vi.fn(() => new Promise<LiveSource[]>((r) => (resolve = r)));
    const { unmount } = renderHook(() => useHubSources(manager, router, start as never));
    unmount();
    await act(async () => resolve([a]));
    expect(a.start).not.toHaveBeenCalled();
  });

  it("unmount stops and detaches everything", async () => {
    const a = new FakeSource("a");
    const { manager, start, router, pipelines } = setup([a]);
    const { unmount } = renderHook(() => useHubSources(manager, router, start as never));
    await waitFor(() => expect(router.attach).toHaveBeenCalled());
    unmount();
    expect(pipelines[0].stop).toHaveBeenCalled();
    expect(router.detach).toHaveBeenCalledWith("a");
    expect(a.stop).toHaveBeenCalled();
  });

  it("restarts an ended webrtc source by itself, re-attaching its pipeline", async () => {
    const a = new FakeSource("a");
    a.kind = "webrtc";
    const { manager, start, router } = setup([a]);
    renderHook(() => useHubSources(manager, router, start as never));
    await waitFor(() => expect(router.attach).toHaveBeenCalledTimes(1));
    act(() => a.emit("ended"));
    await waitFor(() => expect(router.attach).toHaveBeenCalledTimes(2));
    expect(a.start).toHaveBeenCalledTimes(2);
    expect(router.detach).toHaveBeenCalledWith("a");
  });

  it("does not restart an ended local source", async () => {
    const a = new FakeSource("a");
    const { manager, start, router } = setup([a]);
    renderHook(() => useHubSources(manager, router, start as never));
    await waitFor(() => expect(router.attach).toHaveBeenCalledTimes(1));
    act(() => a.emit("ended"));
    await new Promise((r) => setTimeout(r, 20));
    expect(a.start).toHaveBeenCalledTimes(1);
  });

  it("does not restart a webrtc source removed before its restart fires", async () => {
    const a = new FakeSource("a");
    a.kind = "webrtc";
    const { manager, start, router } = setup([a]);
    const { result } = renderHook(() => useHubSources(manager, router, start as never));
    await waitFor(() => expect(router.attach).toHaveBeenCalledTimes(1));
    await act(async () => {
      a.emit("ended");
      await result.current.remove("a");
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(a.start).toHaveBeenCalledTimes(1);
  });

  it("does not restart a webrtc source after unmount", async () => {
    const a = new FakeSource("a");
    a.kind = "webrtc";
    const { manager, start, router } = setup([a]);
    const { unmount } = renderHook(() => useHubSources(manager, router, start as never));
    await waitFor(() => expect(router.attach).toHaveBeenCalledTimes(1));
    act(() => a.emit("ended"));
    unmount();
    await new Promise((r) => setTimeout(r, 20));
    expect(a.start).toHaveBeenCalledTimes(1);
  });

  it("a webrtc drop during a restart triggers another restart", async () => {
    const a = new FakeSource("a");
    a.kind = "webrtc";
    const { manager, start, router } = setup([a]);
    renderHook(() => useHubSources(manager, router, start as never));
    await waitFor(() => expect(router.attach).toHaveBeenCalledTimes(1));
    let release!: () => void;
    a.start.mockImplementationOnce(
      () =>
        new Promise<MediaStream>((r) => {
          release = () => {
            r({ id: "s" } as unknown as MediaStream);
          };
        }),
    );
    act(() => a.emit("ended"));
    await waitFor(() => expect(a.start).toHaveBeenCalledTimes(2));
    act(() => a.emit("ended")); // dropped while the restart is in flight
    await new Promise((r) => setTimeout(r, 10));
    expect(a.start).toHaveBeenCalledTimes(2);
    await act(async () => release());
    await waitFor(() => expect(a.start).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(router.attach).toHaveBeenCalledTimes(3));
  });
});
