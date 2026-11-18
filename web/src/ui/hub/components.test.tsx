import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { LiveSource, LiveSourceStatus } from "../../sources/types";
import { HybridStrip } from "./HybridStrip";
import { SourceTile } from "./SourceTile";
import { EventTimeline } from "./EventTimeline";
import { emptySnapshot, type HubRouterSnapshot } from "./routerPort";
import type { TileVerdict } from "./verdict";
import type { HubSourceView } from "./useHubSources";
import { cv, event, rule } from "./fixtures.test-util";

const connected = (): HubRouterSnapshot => ({
  ...emptySnapshot({ state: "available" }),
  connected: true,
  state: "running",
  device: { checks: 312, matches: 3, failures: 0, dropped: 2, latency: { last: 5000, median: 5400, p95: 9000 } },
  cloud: { ...emptySnapshot({ state: "available" }).cloud, confirmations: 4, dismissed: 1 },
  framesUploaded: { confirm: 3, vision: 2, snapshot: 0 },
  audioClipsUploaded: 1,
  recent: Array.from({ length: 12 }, (_, i) => ({
    at: 1000 + i,
    where: "device" as const,
    kind: "frame-check" as const,
    sourceName: "Kitchen cam",
    room: "Kitchen",
    ruleIds: [],
    outcome: "no-match" as const,
    latencyMs: 5000,
    framesSent: 0,
  })),
});

describe("HybridStrip", () => {
  it("disconnected: not-connected copy, no counts", () => {
    render(<HybridStrip snap={emptySnapshot({ state: "available" })} />);
    expect(screen.getByText("Router not connected yet — counts appear when the hybrid loop is running.")).toBeInTheDocument();
    expect(screen.getByText("Gemini Nano ready")).toBeInTheDocument();
    expect(screen.queryByText(/on-device checks/)).toBeNull();
  });
  it("starting: says the loop is starting, no model verdict yet", () => {
    render(<HybridStrip snap={{ ...emptySnapshot({ state: "unavailable" }), state: "starting" }} />);
    expect(screen.getByText("Starting the hybrid loop…")).toBeInTheDocument();
    expect(screen.getByText("Checking on-device AI…")).toBeInTheDocument();
    expect(screen.queryByText(/cameras paused/)).toBeNull();
  });
  it("locked / off: no false 'cameras paused' pill, says to reload", () => {
    const { unmount } = render(<HybridStrip snap={{ ...emptySnapshot({ state: "unavailable" }), state: "locked" }} />);
    expect(screen.getByText("Running in another tab")).toBeInTheDocument();
    expect(screen.queryByText(/cameras paused/)).toBeNull();
    unmount();
    render(<HybridStrip snap={{ ...emptySnapshot({ state: "unavailable" }), state: "off", error: "rc down" }} />);
    expect(screen.getByText("Hub didn't start — reload to retry")).toBeInTheDocument();
    expect(screen.queryByText(/cameras paused/)).toBeNull();
  });
  it("connected: counter, latencies with — for null", () => {
    render(<HybridStrip snap={connected()} />);
    expect(
      screen.getByText("312 on-device checks · 4 cloud confirmations · 5 frames left the home, all with a reason · 1 sound clip checked in the cloud"),
    ).toBeInTheDocument();
    expect(screen.getByText("on-device 5.4 s median · cloud — median")).toBeInTheDocument();
  });
  it("frames sum confirm, vision and snapshot", () => {
    render(<HybridStrip snap={{ ...connected(), framesUploaded: { confirm: 1, vision: 1, snapshot: 1 } }} />);
    expect(screen.getByText(/3 frames left the home, all with a reason/)).toBeInTheDocument();
  });
  it("never claims 'all with a reason' when some frames had none", () => {
    render(<HybridStrip snap={{ ...connected(), framesUploadedWithoutCause: 3 }} />);
    expect(
      screen.getByText("312 on-device checks · 4 cloud confirmations · 5 frames left the home, 3 without a reason · 1 sound clip checked in the cloud"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/all with a reason/)).toBeNull();
  });
  it("singular counts read naturally", () => {
    const s = connected();
    render(
      <HybridStrip
        snap={{ ...s, device: { ...s.device, checks: 1 }, cloud: { ...s.cloud, confirmations: 1 }, framesUploaded: { confirm: 1, vision: 0, snapshot: 0 }, audioClipsUploaded: 1 }}
      />,
    );
    expect(
      screen.getByText("1 on-device check · 1 cloud confirmation · 1 frame left the home, with a reason · 1 sound clip checked in the cloud"),
    ).toBeInTheDocument();
  });
  it("model states", () => {
    const { rerender } = render(<HybridStrip snap={emptySnapshot({ state: "downloading", progress: 0.42 })} />);
    expect(screen.getByText("Downloading model… 42%")).toBeInTheDocument();
    rerender(<HybridStrip snap={emptySnapshot({ state: "unavailable" })} />);
    expect(screen.getByText("On-device AI unavailable — cameras paused")).toBeInTheDocument();
    rerender(<HybridStrip snap={{ ...connected(), state: "cloud-vision", model: { state: "unavailable" } }} />);
    expect(screen.getByText("Cloud vision mode")).toBeInTheDocument();
  });
  it("fake label and locked notice", () => {
    render(<HybridStrip snap={{ ...connected(), state: "locked" }} fake />);
    expect(screen.getByText("FAKE DATA")).toBeInTheDocument();
    expect(screen.getByText("The hub is already running in another tab.")).toBeInTheDocument();
  });
  it("details list alert snapshots so the rows add up to the headline", () => {
    render(<HybridStrip snap={{ ...connected(), framesUploaded: { confirm: 3, vision: 2, snapshot: 4 } }} />);
    fireEvent.click(screen.getByRole("button", { name: /details/i }));
    const dt = screen.getByText("Alert snapshots sent to phones");
    expect(dt.nextElementSibling?.textContent).toBe("4");
  });
  it("details toggle shows the last 10 decisions", () => {
    render(<HybridStrip snap={connected()} />);
    const btn = screen.getByRole("button", { name: /details/i });
    expect(btn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(btn);
    expect(btn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByTestId("decision-row")).toHaveLength(10);
    expect(screen.getByText(/false alarms avoided/i)).toBeInTheDocument();
  });
});

function view(status: LiveSourceStatus, p: Partial<HubSourceView> = {}, src: Partial<LiveSource> = {}): HubSourceView {
  const source = { id: "s1", name: "Kitchen cam", room: "Kitchen", kind: "local", modalities: ["video"], ...src } as LiveSource;
  return { source, status, error: null, stream: null, level: null, throttled: false, ...p };
}
const verdict: TileVerdict = { text: "✓ Nothing to report", tone: "ok", badge: "on-device", at: null, lastCheckFailed: false };
const noop = () => {};
const tile = (v: HubSourceView, h: Partial<Parameters<typeof SourceTile>[0]> = {}) =>
  render(<SourceTile view={v} verdict={verdict} alert={null} onRetry={noop} onPickFile={noop} onRemove={noop} {...h} />);

describe("SourceTile", () => {
  it("live: name, room, verdict, badge", () => {
    tile(view("live"));
    expect(screen.getByText("Kitchen cam")).toBeInTheDocument();
    expect(screen.getByText("Kitchen")).toBeInTheDocument();
    expect(screen.getByText("✓ Nothing to report")).toBeInTheDocument();
    expect(screen.getByText("on-device")).toBeInTheDocument();
  });
  it("starting", () => {
    tile(view("starting"));
    expect(screen.getByText("Connecting…")).toBeInTheDocument();
  });
  it("needs-input file → Pick file", () => {
    tile(view("needs-input", {}, { kind: "file" }));
    expect(screen.getByText("Pick the video file again to resume")).toBeInTheDocument();
    expect(screen.getByLabelText("Pick file")).toBeInTheDocument();
  });
  it("needs-input other → not set up here", () => {
    tile(view("needs-input"));
    expect(screen.getByText("This source isn't set up on this laptop")).toBeInTheDocument();
  });
  it("error → Retry", () => {
    const onRetry = vi.fn();
    tile(view("error", { error: "Permission denied" }), { onRetry });
    expect(screen.getByText("Permission denied")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
  });
  it("ended → copy per kind and Reconnect", () => {
    const onRetry = vi.fn();
    const { unmount } = tile(view("ended"), { onRetry });
    expect(screen.getByText("Camera disconnected")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reconnect" }));
    expect(onRetry).toHaveBeenCalled();
    unmount();
    tile(view("ended", {}, { kind: "file" }));
    expect(screen.getByText("Video ended")).toBeInTheDocument();
  });
  it("ended audio-only → Microphone disconnected", () => {
    tile(view("ended", {}, { modalities: ["audio"] }));
    expect(screen.getByText("Microphone disconnected")).toBeInTheDocument();
  });
  it("remove needs an inline confirm", () => {
    const onRemove = vi.fn();
    tile(view("live"), { onRemove });
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(onRemove).not.toHaveBeenCalled();
    expect(screen.getByText("Remove this source?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(onRemove).toHaveBeenCalled();
  });
  it("a failed pipeline on an idle source shows the error and Retry, not Connecting…", () => {
    const onRetry = vi.fn();
    tile(view("idle", { error: "AudioContext failed" }), { onRetry });
    expect(screen.queryByText("Connecting…")).toBeNull();
    expect(screen.getByText("Checks stopped: AudioContext failed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
  });
  it("a failed pipeline on a live source keeps the preview and says checks stopped", () => {
    const { container } = tile(view("live", { error: "boom" }));
    expect(container.querySelector("video")).not.toBeNull();
    expect(screen.getByText("Checks stopped: boom")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
  it("alert border class", () => {
    const { container } = render(
      <SourceTile view={view("live")} verdict={verdict} alert="critical" onRetry={noop} onPickFile={noop} onRemove={noop} />,
    );
    expect(container.querySelector(".tile")).toHaveClass("alert-critical");
  });
  it("failed check note", () => {
    render(<SourceTile view={view("live")} verdict={{ ...verdict, lastCheckFailed: true }} alert={null} onRetry={noop} onPickFile={noop} onRemove={noop} />);
    expect(screen.getByText("last check failed")).toBeInTheDocument();
  });
});

describe("EventTimeline", () => {
  const rules = new Map([["r1", rule({ confirmInCloud: true })]]);
  it("loading and empty", () => {
    const { rerender } = render(<EventTimeline state={{ status: "loading" }} rules={rules} />);
    expect(screen.getByText("Loading events…")).toBeInTheDocument();
    rerender(<EventTimeline state={{ status: "ready", events: [] }} rules={rules} />);
    expect(screen.getByText("No events yet. When a rule matches, it shows up here.")).toBeInTheDocument();
  });
  it("rows with path, alert text, just now, ack", () => {
    render(
      <EventTimeline
        state={{
          status: "ready",
          events: [
            event({ createdAt: null, cloud: cv(true) }),
            event({ id: "e2", ack: { by: "u", at: null as never, kind: "false_alarm" }, severity: "info" }),
          ],
        }}
        rules={rules}
      />,
    );
    expect(screen.getAllByText("Unattended fire")).toHaveLength(2);
    expect(screen.getAllByText("Kitchen · Kitchen cam")).toHaveLength(2);
    expect(screen.getByText("on-device → cloud confirmed")).toBeInTheDocument();
    expect(screen.getAllByText("Smoke near the stove")).toHaveLength(2);
    expect(screen.getByText("just now")).toBeInTheDocument();
    expect(screen.getByText("Marked false alarm")).toBeInTheDocument();
  });
  it("highlights only the newest unacknowledged warning/critical event", () => {
    const { container } = render(
      <EventTimeline
        state={{ status: "ready", events: [event({ id: "a", severity: "info" }), event({ id: "b" }), event({ id: "c" })] }}
        rules={rules}
      />,
    );
    const hl = container.querySelectorAll(".highlight");
    expect(hl).toHaveLength(1);
    expect(hl[0]).toHaveAttribute("data-id", "b");
  });
  it("error → Retry", () => {
    const retry = vi.fn();
    render(<EventTimeline state={{ status: "error", message: "permission-denied", retry }} rules={rules} />);
    expect(screen.getByText(/permission-denied/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalled();
  });
});
