import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { SourceManager } from "../../sources/manager";
import type { LiveSource } from "../../sources/types";
import type { Pipeline, PipelineEvents } from "../pipeline";
import { TriggerDebugScreen } from "./TriggerDebugScreen";

function fakeSource(): LiveSource {
  return {
    id: "s1",
    name: "Laptop cam",
    room: "Living room",
    kind: "local",
    modalities: ["video", "audio"],
    status: () => "idle",
    start: vi.fn(async () => ({}) as MediaStream),
    stop: vi.fn(),
    onStatus: () => () => {},
  };
}

function fakePipeline() {
  const handlers: { [K in keyof PipelineEvents]?: (e: PipelineEvents[K]) => void } = {};
  const p: Pipeline = {
    on: (type, cb) => {
      (handlers as Record<string, unknown>)[type] = cb;
      return () => {};
    },
    boost: vi.fn(),
    forceHeartbeat: vi.fn(async () => {}),
    stats: () => ({ candidates: 0, audioEvents: 0, throttled: false }),
    stop: vi.fn(),
  };
  return { p, handlers };
}

function setup(startImpl?: () => Promise<Pipeline>) {
  const src = fakeSource();
  const manager = {
    load: vi.fn(async () => [src]),
    list: () => [src],
    addLocal: vi.fn(async () => src),
    addFile: vi.fn(async () => src),
    addWebRtc: vi.fn(),
    provideFile: vi.fn(() => src),
    remove: vi.fn(async () => {}),
  } as unknown as SourceManager;
  const scan = vi.fn(async () => ({
    cameras: [{ deviceId: "cam1", label: "Integrated Camera" }],
    mics: [{ deviceId: "mic1", label: "Built-in Mic" }],
  }));
  const fp = fakePipeline();
  const start = vi.fn(startImpl ?? (async () => fp.p));
  const view = render(<TriggerDebugScreen manager={manager} scan={scan} start={start} />);
  return { manager, scan, start, src, view, ...fp };
}

describe("TriggerDebugScreen", () => {
  it("lists saved sources with their room", async () => {
    setup();
    expect(await screen.findByText(/Laptop cam/)).toBeInTheDocument();
    expect(screen.getByText(/Living room/)).toBeInTheDocument();
  });

  it("scans devices into the add form", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Scan devices" }));
    expect(await screen.findByRole("option", { name: "Integrated Camera" })).toBeInTheDocument();
  });

  it("adds a local source with name, room and camera", async () => {
    const { manager } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Scan devices" }));
    await screen.findByRole("option", { name: "Integrated Camera" });
    await userEvent.type(screen.getByLabelText("Name"), "Kitchen cam");
    await userEvent.type(screen.getByLabelText("Room"), "Kitchen");
    await userEvent.selectOptions(screen.getByLabelText("Camera"), "cam1");
    await userEvent.click(screen.getByRole("button", { name: "Add source" }));
    expect(manager.addLocal).toHaveBeenCalledWith({ name: "Kitchen cam", room: "Kitchen", videoDeviceId: "cam1", audioDeviceId: undefined });
  });

  it("shows candidates and T3-hinted audio events once started", async () => {
    const { handlers } = setup();
    await userEvent.click(await screen.findByRole("button", { name: "Start" }));
    await waitFor(() => expect(handlers["frame-candidate"]).toBeDefined());
    const blob = new Blob(["x"], { type: "image/jpeg" });
    globalThis.URL.createObjectURL ??= () => "blob:x";
    globalThis.URL.revokeObjectURL ??= () => {};
    handlers["frame-candidate"]!({
      sourceId: "s1", sourceName: "Laptop cam", room: "Living room", reason: "motion", at: Date.now(),
      jpeg: blob, changedFraction: 0.05, recentFrames: () => [blob, blob],
    });
    handlers["audio-event"]!({
      sourceId: "s1", sourceName: "Laptop cam", room: "Living room", reason: "spike", at: Date.now(),
      levelDbfs: -20, floorDbfs: -60, alarmPattern: "t3", clip: async () => blob, frame: null,
    });
    expect(await screen.findByText(/motion 0\.050/)).toBeInTheDocument();
    expect(screen.getByText("2 frames")).toBeInTheDocument();
    expect(screen.getByText("T3")).toBeInTheDocument();
  });
});

describe("TriggerDebugScreen lifecycle (review fixes)", () => {
  it("ignores a second Start while the first is still starting", async () => {
    const fp = fakePipeline();
    let release!: (p: Pipeline) => void;
    const { start } = setup(() => new Promise<Pipeline>((r) => (release = r)));
    const btn = await screen.findByRole("button", { name: "Start" });
    await userEvent.click(btn);
    await userEvent.click(btn);
    release(fp.p);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("releases the source and pipeline on unmount, even if start finishes later", async () => {
    const fp = fakePipeline();
    let release!: (p: Pipeline) => void;
    const { src, view } = setup(() => new Promise<Pipeline>((r) => (release = r)));
    await userEvent.click(await screen.findByRole("button", { name: "Start" }));
    view.unmount();
    release(fp.p);
    await waitFor(() => expect(fp.p.stop).toHaveBeenCalled());
    expect(src.stop).toHaveBeenCalled();
  });

  it("shows Start again when the source ends", async () => {
    const { handlers } = setup();
    await userEvent.click(await screen.findByRole("button", { name: "Start" }));
    await waitFor(() => expect(handlers.status).toBeDefined());
    act(() => handlers.status!({ status: "ended" }));
    expect(await screen.findByRole("button", { name: "Start" })).toBeInTheDocument();
  });
});
