import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box } from "../../inference/cloud/boxes";
import type { LiveSource } from "../../sources/types";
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

describe("SourceTile boxes (P72)", () => {
  // The tile went live at t=1 s; the boxes below are from t=8 s.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(1_000);
  });
  afterEach(() => vi.useRealTimers());

  it("hides boxes from before the source went live again, and while it is not live", () => {
    const props = { view: view(), verdict, alert: null, onRetry: noop, onPickFile: noop, onRemove: noop, now: 20_000, onToggleBoxes: noop, boxesOn: true, boxes: { boxes: [flame], at: 8_000 } };
    const { container, rerender } = render(<SourceTile {...props} />);
    expect(container.querySelector(".box-overlay")).not.toBeNull();

    rerender(<SourceTile {...props} view={{ ...view(), status: "ended" }} />);
    expect(screen.queryByText(/^cloud · /)).toBeNull();

    vi.setSystemTime(30_000);
    rerender(<SourceTile {...props} now={31_000} />);
    expect(container.querySelector(".box-overlay")).toBeNull();
    expect(screen.getByText(/Boxes come from cloud checks, none yet/)).toBeInTheDocument();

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

  it("says boxes come from the cloud when there are none yet", () => {
    tile({ boxesOn: true, boxes: null, nanoPath: true });
    expect(screen.getByText("Boxes come from cloud checks, none yet (on-device checks don't draw boxes)")).toBeInTheDocument();
  });

  it("drops the on-device note off the Nano path", () => {
    tile({ boxesOn: true, boxes: null, nanoPath: false });
    expect(screen.getByText("Boxes come from cloud checks, none yet")).toBeInTheDocument();
  });

  it("toggles with Show boxes / Hide boxes", () => {
    const onToggleBoxes = vi.fn();
    const { rerender } = tile({ boxesOn: false, onToggleBoxes });
    fireEvent.click(screen.getByRole("button", { name: "Show boxes" }));
    expect(onToggleBoxes).toHaveBeenCalledWith(true);
    rerender(<SourceTile view={view()} verdict={verdict} alert={null} onRetry={noop} onPickFile={noop} onRemove={noop} boxesOn onToggleBoxes={onToggleBoxes} />);
    fireEvent.click(screen.getByRole("button", { name: "Hide boxes" }));
    expect(onToggleBoxes).toHaveBeenLastCalledWith(false);
  });

  it("has no toggle on audio-only tiles", () => {
    tile({ view: view(["audio"]) });
    expect(screen.queryByRole("button", { name: /boxes/ })).toBeNull();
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
