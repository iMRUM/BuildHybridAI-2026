import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box } from "../../inference/cloud/boxes";
import type { LiveSource } from "../../sources/types";
import { readFileSync } from "node:fs";
import { BoxOverlay } from "./BoxOverlay";
import { SourceTile } from "./SourceTile";
import { useBoxToggle } from "./useBoxToggle";
import type { HubSourceView } from "./useHubSources";
import type { TileVerdict } from "./verdict";

const flame: Box = { label: "flame", box: [100, 100, 400, 400], kind: "rule", ruleId: "unattended-fire" };
const person: Box = { label: "person", box: [300, 500, 900, 700], kind: "person" };
const verdict: TileVerdict = { text: "Fire", tone: "critical", badge: "cloud ✓", at: null, lastCheckFailed: false };
const noop = () => {};
function view(modalities: ("video" | "audio")[] = ["video"]): HubSourceView {
  const source = { id: "s1", name: "Kitchen cam", room: "Kitchen", kind: "local", modalities } as unknown as LiveSource;
  return { source, status: "live", error: null, stream: null, level: null, throttled: false };
}
const tile = (p: Partial<Parameters<typeof SourceTile>[0]> = {}) =>
  render(<SourceTile view={view()} verdict={verdict} alert={null} onRetry={noop} onPickFile={noop} onRemove={noop} now={20_000} onToggleBoxes={noop} {...p} />);

/** jsdom videos never report a size; give them one (640x360 shown in a 320x180 box). */
function measuredVideos() {
  const proto = HTMLVideoElement.prototype;
  const w = Object.getOwnPropertyDescriptor(proto, "videoWidth");
  const h = Object.getOwnPropertyDescriptor(proto, "videoHeight");
  Object.defineProperty(proto, "videoWidth", { configurable: true, get: () => 640 });
  Object.defineProperty(proto, "videoHeight", { configurable: true, get: () => 360 });
  const rect = vi.spyOn(proto, "getBoundingClientRect").mockReturnValue({ width: 320, height: 180 } as DOMRect);
  return () => {
    if (w) Object.defineProperty(proto, "videoWidth", w);
    if (h) Object.defineProperty(proto, "videoHeight", h);
    rect.mockRestore();
  };
}

describe("BoxOverlay placement (P75)", () => {
  it("draws nothing over a video that has not reported its size", () => {
    const video = document.createElement("video");
    const { container } = render(<BoxOverlay boxes={[flame]} video={video} fit="cover" />);
    expect(container.querySelectorAll(".box")).toHaveLength(0);
  });

  it("places boxes over a whole image by percentage", () => {
    const { container } = render(<BoxOverlay boxes={[flame]} video={null} fit="whole" />);
    const b = container.querySelector<HTMLElement>(".box")!;
    expect(b.style.left).toBe("10%");
    expect(b.style.width).toBe("30%");
  });

  it("is hidden from screen readers (the visible caption says it)", () => {
    const { container } = render(<BoxOverlay boxes={[flame]} video={null} fit="whole" />);
    const o = container.querySelector(".box-overlay")!;
    expect(o.getAttribute("aria-hidden")).toBe("true");
    expect(o.hasAttribute("aria-label")).toBe(false);
  });

  it("colours person boxes with the --box-person token", () => {
    const css = readFileSync(`${process.cwd()}/src/ui/hub/boxOverlay.css`, "utf8");
    const rule = /\.box-person\s*\{([^}]*)\}/.exec(css)![1];
    expect(rule).toContain("var(--box-person)");
    expect(rule).not.toMatch(/#[0-9a-f]{3,8}/i);
    expect(readFileSync(`${process.cwd()}/src/styles.css`, "utf8")).toMatch(/--box-person:/);
  });
});

describe("SourceTile boxes (P72)", () => {
  // The tile went live at t=1 s; the boxes below are from t=8 s.
  let unmeasure: () => void;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(1_000);
    unmeasure = measuredVideos();
  });
  afterEach(() => {
    vi.useRealTimers();
    unmeasure();
  });

  it("hides boxes from before the source went live again, and while it is not live", () => {
    const props = { view: view(), verdict, alert: null, onRetry: noop, onPickFile: noop, onRemove: noop, now: 20_000, onToggleBoxes: noop, boxesOn: true, boxes: { boxes: [flame], at: 8_000 } };
    const { container, rerender } = render(<SourceTile {...props} />);
    expect(container.querySelector(".box-overlay")).not.toBeNull();

    rerender(<SourceTile {...props} view={{ ...view(), status: "ended" }} />);
    expect(screen.queryByText(/^cloud · /)).toBeNull();

    vi.setSystemTime(30_000);
    rerender(<SourceTile {...props} now={31_000} />);
    expect(container.querySelector(".box-overlay")).toBeNull();
    expect(screen.getByText(/Outlines come from cloud checks; none yet/)).toBeInTheDocument();

    rerender(<SourceTile {...props} now={33_000} boxes={{ boxes: [flame], at: 32_000 }} />);
    expect(container.querySelector(".box-overlay")).not.toBeNull();
  });

  it("draws nothing while the toggle is off, even with boxes", () => {
    const { container } = tile({ boxesOn: false, boxes: { boxes: [flame], at: 8_000 } });
    expect(container.querySelector(".box-overlay")).toBeNull();
    expect(screen.queryByText("flame")).toBeNull();
  });

  it("draws labelled boxes and their age when on", () => {
    const { container } = tile({ boxesOn: true, boxes: { boxes: [flame, person], at: 8_000 } });
    expect(container.querySelector(".box-overlay")).not.toBeNull();
    expect(container.querySelectorAll(".box-rule")).toHaveLength(1);
    expect(container.querySelectorAll(".box-person")).toHaveLength(1);
    expect(screen.getByText("flame")).toBeInTheDocument();
    expect(screen.getByText(/^cloud · /)).toBeInTheDocument();
  });

  it("names the boxes in the caption (P76)", () => {
    tile({ boxesOn: true, boxes: { boxes: [flame, person], at: 8_000 } });
    expect(screen.getByText("cloud · flame, person · 12 s ago")).toBeInTheDocument();
  });

  it("an empty box list says only where and when (P76)", () => {
    tile({ boxesOn: true, boxes: { boxes: [], at: 8_000 } });
    expect(screen.getByText("cloud · 12 s ago")).toBeInTheDocument();
  });

  it("a live video that never reports its size draws no box but keeps the caption (P76)", () => {
    unmeasure();
    unmeasure = () => {};
    const { container } = tile({ boxesOn: true, boxes: { boxes: [flame], at: 8_000 } });
    expect(container.querySelector("video")?.videoWidth).toBe(0);
    expect(container.querySelector(".box")).toBeNull();
    expect(container.querySelector(".tile-boxes-caption")?.textContent).toMatch(/^cloud · .* s ago$/);
  });

  it("says boxes come from the cloud when there are none yet", () => {
    tile({ boxesOn: true, boxes: null, nanoPath: true });
    expect(screen.getByText("Outlines come from cloud checks; none yet (checks on this laptop don't draw them)")).toBeInTheDocument();
  });

  it("drops the on-device note off the Nano path", () => {
    tile({ boxesOn: true, boxes: null, nanoPath: false });
    expect(screen.getByText("Outlines come from cloud checks; none yet")).toBeInTheDocument();
  });

  it("toggles with Show boxes / Hide boxes", () => {
    const onToggleBoxes = vi.fn();
    const { rerender } = tile({ boxesOn: false, onToggleBoxes });
    fireEvent.click(screen.getByRole("button", { name: "Camera options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Outline what the cloud sees" }));
    expect(onToggleBoxes).toHaveBeenCalledWith(true);
    rerender(<SourceTile view={view()} verdict={verdict} alert={null} onRetry={noop} onPickFile={noop} onRemove={noop} boxesOn onToggleBoxes={onToggleBoxes} />);
    fireEvent.click(screen.getByRole("button", { name: "Camera options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Hide outlines" }));
    expect(onToggleBoxes).toHaveBeenLastCalledWith(false);
  });

  it("puts the boxes toggle in the tile's ⋯ menu, keeping the footer one line (P75, P78)", () => {
    tile({ boxesOn: false });
    expect(screen.queryByRole("button", { name: "Outline what the cloud sees" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Camera options" }));
    expect(screen.getByRole("menuitem", { name: "Outline what the cloud sees" }).closest(".tile-title")).not.toBeNull();
  });

  it("has no toggle on audio-only tiles", () => {
    tile({ view: view(["audio"]) });
    fireEvent.click(screen.getByRole("button", { name: "Camera options" }));
    expect(screen.queryByRole("menuitem", { name: /outline/i })).toBeNull();
  });
});

describe("useBoxToggle", () => {
  it("is off by default and persists per source", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } as Storage;
    const { result } = renderHook(() => useBoxToggle("s1", storage));
    expect(result.current[0]).toBe(false);
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
    expect(store.get("hearthguard.boxes.s1")).toBe("1");
    expect(renderHook(() => useBoxToggle("s1", storage)).result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(store.has("hearthguard.boxes.s1")).toBe(false);
  });

  it("still toggles when storage throws", () => {
    const boom = () => {
      throw new Error("denied");
    };
    const storage = { getItem: boom, setItem: boom, removeItem: boom } as unknown as Storage;
    const { result } = renderHook(() => useBoxToggle("s1", storage));
    expect(result.current[0]).toBe(false);
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
  });
});
