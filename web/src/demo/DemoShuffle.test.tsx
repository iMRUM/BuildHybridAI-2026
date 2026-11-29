import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { advance, demoClipUrl, loadManifest, resetDemoClips } from "./clips";
import { DemoShuffle, demoTileExtra } from "./DemoShuffle";

const MANIFEST = {
  version: 1,
  scenarios: {
    fire: [{ file: "fire/candle-curtain-84.mp4", sec: 64, title: "Candle curtain" }],
    creek: [{ file: "creek/footpath-84.mp4", sec: 64, title: "Footpath" }],
    hillside: [{ file: "hillside/dry-grass-84.mp4", sec: 64, title: "Dry grass" }],
  },
};
const fetchOk = async () => new Response(JSON.stringify(MANIFEST));

describe("DemoShuffle (P84)", () => {
  beforeEach(() => {
    resetDemoClips();
    sessionStorage.clear();
  });

  it("is offered only for demo cameras", () => {
    expect(demoTileExtra("cam-1", () => {})).toBeUndefined();
    expect(demoTileExtra("demo-living", () => {})).toBeDefined();
  });

  it("click picks a new clip, restarts the camera and says which one", async () => {
    await loadManifest(fetchOk);
    const restart = vi.fn();
    render(<DemoShuffle sourceId="demo-living" onShuffled={restart} fetchFn={fetchOk} />);
    const before = demoClipUrl("demo-living");
    fireEvent.click(await screen.findByRole("button", { name: "Shuffle clip" }));
    expect(demoClipUrl("demo-living")).not.toBe(before);
    expect(restart).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("Candle curtain · 2 of 2");
  });

  it("is disabled with one clip", async () => {
    await loadManifest(fetchOk);
    render(<DemoShuffle sourceId="demo-hallway" onShuffled={() => {}} fetchFn={fetchOk} />);
    expect(await screen.findByRole("button", { name: "Shuffle clip" })).toBeDisabled();
  });

  it("restarts a camera that had no clip once the manifest brings one", async () => {
    const restart = vi.fn();
    let release!: () => void;
    const slow = () => new Promise<Response>((r) => (release = () => r(new Response(JSON.stringify(MANIFEST)))));
    render(<DemoShuffle sourceId="demo-hillside" onShuffled={restart} fetchFn={slow} />);
    expect(restart).not.toHaveBeenCalled();
    await act(async () => {
      release();
      await loadManifest(slow);
    });
    expect(restart).toHaveBeenCalledTimes(1);
  });

  it("does not restart a camera that already played its bundled clip", async () => {
    const restart = vi.fn();
    render(<DemoShuffle sourceId="demo-living" onShuffled={restart} fetchFn={fetchOk} />);
    await act(async () => {
      await loadManifest(fetchOk);
    });
    expect(restart).not.toHaveBeenCalled();
  });

  it("P87: restarts its camera when the clip advances on its own", async () => {
    await loadManifest(fetchOk);
    const restart = vi.fn();
    render(<DemoShuffle sourceId="demo-living" onShuffled={restart} fetchFn={fetchOk} />);
    await screen.findByRole("button", { name: "Shuffle clip" });
    act(() => void advance("demo-living"));
    expect(restart).toHaveBeenCalledTimes(1);
  });

  it("P87: a shuffle click restarts the camera once, not twice", async () => {
    await loadManifest(fetchOk);
    const restart = vi.fn();
    render(<DemoShuffle sourceId="demo-living" onShuffled={restart} fetchFn={fetchOk} />);
    fireEvent.click(await screen.findByRole("button", { name: "Shuffle clip" }));
    expect(restart).toHaveBeenCalledTimes(1);
  });
});
