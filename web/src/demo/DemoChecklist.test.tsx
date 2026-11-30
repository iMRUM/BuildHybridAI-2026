import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventDoc, Source } from "../rules/model";
import { event } from "../ui/hub/fixtures.test-util";
import { HYBRID_DETAILS_OPENED, OPEN_HYBRID_DETAILS } from "../ui/hub/HybridPanel";
import { DEMO_SOURCES } from "./catalog";
import { loadManifest, resetDemoClips } from "./clips";
import { DemoChecklist } from "./DemoChecklist";

const src = (id: string): Source => DEMO_SOURCES.find((s) => s.id === id)!;
const sources = [src("demo-living"), src("demo-counter")];
const consent = <button type="button">Check cameras in the cloud…</button>;

function show(p: { nano?: boolean; cloudVision?: boolean; events?: EventDoc[] } = {}) {
  return render(
    <DemoChecklist uid="g1" consent={consent} sources={sources} events={p.events ?? []} nano={p.nano ?? false} cloudVision={p.cloudVision ?? false} />,
  );
}
const card = () => screen.getByRole("region", { name: "What to watch" });
function tileFor(sourceId: string) {
  const tile = document.createElement("article");
  tile.dataset.sourceId = sourceId;
  tile.scrollIntoView = vi.fn();
  document.body.append(tile);
  return tile;
}

beforeEach(() => {
  localStorage.clear();
  resetDemoClips();
});
afterEach(cleanup);

describe("DemoChecklist", () => {
  it("consent row without nano", () => {
    show();
    expect(within(card()).getByText("Start the cloud checks")).toBeInTheDocument();
    expect(within(card()).getByRole("button", { name: "Check cameras in the cloud…" })).toBeInTheDocument();
    // Review: Nano may be downloadable or downloading, so the row never claims it is absent.
    expect(within(card()).getByText("Gemini Nano isn't ready in this Chrome")).toBeInTheDocument();
  });

  it("P102: row 1 shows a disabled Getting ready… until the consent control is ready", () => {
    const { rerender } = render(
      <DemoChecklist uid="g1" consent={null} consentReady={false} sources={sources} events={[]} nano={false} cloudVision={false} />,
    );
    expect(within(card()).getByRole("button", { name: "Getting ready…" })).toBeDisabled();
    expect(within(card()).queryByRole("button", { name: "Check cameras in the cloud…" })).toBeNull();
    rerender(<DemoChecklist uid="g1" consent={consent} consentReady sources={sources} events={[]} nano={false} cloudVision={false} />);
    expect(within(card()).getByRole("button", { name: "Check cameras in the cloud…" })).toBeInTheDocument();
    expect(within(card()).queryByRole("button", { name: "Getting ready…" })).toBeNull();
  });

  it("a fired row stays ticked after its event leaves the newest-50 list", () => {
    const { rerender } = show({ cloudVision: true, events: [event({ sourceId: "demo-living" })] });
    rerender(<DemoChecklist uid="g1" consent={consent} sources={sources} events={[]} nano={false} cloudVision />);
    expect(within(card()).getByRole("button", { name: /Unattended fire.*Living room/ })).toHaveTextContent("Fired");
  });

  it("nano row", () => {
    show({ nano: true });
    expect(within(card()).getByText("Checks run on this laptop (Gemini Nano)")).toBeInTheDocument();
    expect(within(card()).queryByRole("button", { name: "Check cameras in the cloud…" })).toBeNull();
  });

  it("camera row ticks", () => {
    show({ cloudVision: true, events: [event({ sourceId: "demo-living" })] });
    const row = within(card()).getByRole("button", { name: /Unattended fire.*Living room/ });
    expect(row).toHaveTextContent("Fired");
    expect(within(card()).getByRole("button", { name: /Cat on the counter.*Kitchen/ })).toHaveTextContent("Waiting");
  });

  it("row click highlights the camera", () => {
    vi.useFakeTimers();
    const tile = document.createElement("article");
    tile.dataset.sourceId = "demo-living";
    tile.scrollIntoView = vi.fn();
    document.body.append(tile);
    show({ cloudVision: true });
    fireEvent.click(within(card()).getByRole("button", { name: /Unattended fire.*Living room/ }));
    expect(tile.classList.contains("tile-spotlight")).toBe(true);
    expect(tile.scrollIntoView).toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(2000));
    expect(tile.classList.contains("tile-spotlight")).toBe(false);
    tile.remove();
    vi.useRealTimers();
  });

  it("P102: a repeat click restarts the full highlight", () => {
    vi.useFakeTimers();
    const tile = tileFor("demo-living");
    show({ cloudVision: true });
    const row = within(card()).getByRole("button", { name: /Unattended fire.*Living room/ });
    fireEvent.click(row);
    act(() => vi.advanceTimersByTime(1500));
    fireEvent.click(row);
    act(() => vi.advanceTimersByTime(1000));
    expect(tile.classList.contains("tile-spotlight")).toBe(true);
    act(() => vi.advanceTimersByTime(1000));
    expect(tile.classList.contains("tile-spotlight")).toBe(false);
    tile.remove();
    vi.useRealTimers();
  });

  it("P102: highlights on two cameras keep their own timers", () => {
    vi.useFakeTimers();
    const living = tileFor("demo-living");
    const counter = tileFor("demo-counter");
    show({ cloudVision: true });
    fireEvent.click(within(card()).getByRole("button", { name: /Unattended fire.*Living room/ }));
    act(() => vi.advanceTimersByTime(1000));
    fireEvent.click(within(card()).getByRole("button", { name: /Cat on the counter.*Kitchen/ }));
    act(() => vi.advanceTimersByTime(1000));
    expect(living.classList.contains("tile-spotlight")).toBe(false);
    expect(counter.classList.contains("tile-spotlight")).toBe(true);
    act(() => vi.advanceTimersByTime(1000));
    expect(counter.classList.contains("tile-spotlight")).toBe(false);
    living.remove();
    counter.remove();
    vi.useRealTimers();
  });

  it("details row dispatches open", () => {
    const heard = vi.fn();
    window.addEventListener(OPEN_HYBRID_DETAILS, heard);
    show({ nano: true });
    const row = within(card()).getByRole("button", { name: /See how it decided/ });
    fireEvent.click(row);
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener(OPEN_HYBRID_DETAILS, heard);
    act(() => void window.dispatchEvent(new Event(HYBRID_DETAILS_OPENED)));
    expect(within(card()).getByRole("button", { name: /See how it decided/ })).toHaveTextContent("Seen");
  });

  it("skip hides it", () => {
    const { container } = show();
    fireEvent.click(within(card()).getByRole("button", { name: "Skip" }));
    expect(container.textContent).toBe("");
    expect(localStorage.getItem("hearthguard.p38.checklist.g1")).toBe("skipped");
  });

  const both = () => [event({ sourceId: "demo-living" }), event({ sourceId: "demo-counter" })];
  const openDetails = () => act(() => void window.dispatchEvent(new Event(HYBRID_DETAILS_OPENED)));

  it("P102: the status region is there before completion and gets the text when done", () => {
    const { rerender } = show({ nano: true });
    const status = within(card()).getByRole("status");
    expect(status).toHaveTextContent(/^$/);
    rerender(<DemoChecklist uid="g1" consent={consent} sources={sources} events={both()} nano cloudVision={false} />);
    openDetails();
    expect(within(card()).getByRole("status")).toBe(status);
    expect(status).toHaveTextContent("All rules fired");
  });

  it("P102: done collapses to one line, Show steps reopens the rows", () => {
    show({ nano: true, events: both() });
    openDetails();
    expect(within(card()).queryByRole("button", { name: /Unattended fire/ })).toBeNull();
    const toggle = within(card()).getByRole("button", { name: "Show steps" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(within(card()).getByRole("button", { name: /Unattended fire/ })).toBeInTheDocument();
    expect(within(card()).getByRole("button", { name: "Hide steps" })).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(within(card()).getByRole("button", { name: "Hide steps" }));
    expect(within(card()).queryByRole("button", { name: /Unattended fire/ })).toBeNull();
  });

  it("P102: a card that is no longer complete shows its rows again", () => {
    const { rerender } = show({ nano: true, events: both() });
    openDetails();
    expect(within(card()).getByRole("button", { name: "Show steps" })).toBeInTheDocument();
    rerender(<DemoChecklist uid="g2" consent={consent} sources={sources} events={[]} nano cloudVision={false} />);
    expect(within(card()).getByRole("button", { name: /Unattended fire/ })).toBeInTheDocument();
    expect(within(card()).queryByRole("button", { name: "Show steps" })).toBeNull();
    expect(within(card()).getByRole("status")).toHaveTextContent(/^$/);
  });

  it("P102: No clip yet turns to Waiting… when the manifest lists a clip, with no redraw from the hub", async () => {
    render(<DemoChecklist uid="g1" consent={consent} sources={[src("demo-lab")]} events={[]} nano={false} cloudVision />);
    const row = () => within(card()).getByRole("button", { name: /Lab bench.*Science lab/ });
    expect(row()).toHaveTextContent("No clip yet");
    const listing = { scenarios: { lab: [{ file: "lab/bench-84.mp4", sec: 64, title: "Bench" }] } };
    await act(() => loadManifest(async () => new Response(JSON.stringify(listing), { status: 200 })));
    expect(row()).toHaveTextContent("Waiting…");
  });

  it("P102 review: completing the card from a row keeps keyboard focus on Show steps", () => {
    show({ nano: true, events: both() });
    const details = within(card()).getByRole("button", { name: /See how it decided/ });
    details.focus();
    openDetails();
    expect(within(card()).getByRole("button", { name: "Show steps" })).toHaveFocus();
  });

  it("P102 review: re-completing after the card reopened starts collapsed again", async () => {
    const lab = src("demo-lab");
    const { rerender } = render(<DemoChecklist uid="g1" consent={consent} sources={[...sources, lab]} events={both()} nano cloudVision={false} />);
    openDetails();
    fireEvent.click(within(card()).getByRole("button", { name: "Show steps" }));
    // The manifest lists a clip for the lab camera: its row now waits, so the card is no longer done.
    const listing = { scenarios: { lab: [{ file: "lab/bench-84.mp4", sec: 64, title: "Bench" }] } };
    await act(() => loadManifest(async () => new Response(JSON.stringify(listing), { status: 200 })));
    expect(within(card()).queryByRole("button", { name: /Show steps|Hide steps/ })).toBeNull();
    rerender(<DemoChecklist uid="g1" consent={consent} sources={[...sources, lab]} events={[...both(), event({ sourceId: "demo-lab" })]} nano cloudVision={false} />);
    expect(within(card()).getByRole("button", { name: "Show steps" })).toHaveAttribute("aria-expanded", "false");
    expect(within(card()).queryByRole("button", { name: /Lab bench/ })).toBeNull();
  });

  it("complete shows all fired", () => {
    show({ nano: true, events: [event({ sourceId: "demo-living" }), event({ sourceId: "demo-counter" })] });
    act(() => void window.dispatchEvent(new Event(HYBRID_DETAILS_OPENED)));
    expect(within(card()).getByText("All rules fired")).toBeInTheDocument();
    fireEvent.click(within(card()).getByRole("button", { name: "Hide" }));
    expect(screen.queryByRole("region", { name: "What to watch" })).toBeNull();
    expect(localStorage.getItem("hearthguard.p38.checklist.g1")).toBe("done");
  });
});
