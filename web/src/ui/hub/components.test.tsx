import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Timestamp } from "firebase/firestore";
import type { LiveSource, LiveSourceStatus } from "../../sources/types";
import { HybridPanel, ModelStatus } from "./HybridPanel";
import { phoneStatusText, SourceTile } from "./SourceTile";
import { AddSourcePanel } from "./AddSourcePanel";
import { PairPhoneQr } from "./PairPhoneQr";
import { WebRtcSource } from "../../sources/webrtc";
import { EventTimeline } from "./EventTimeline";
import { emptySnapshot, type HubDecision, type HubRouterSnapshot } from "./routerPort";
import { tileVerdict, type TileVerdict } from "./verdict";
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

describe("P43 hub details", () => {
  it("Gemini Nano is never machine-translated", () => {
    const { container } = render(<ModelStatus snap={emptySnapshot({ state: "available" })} />);
    const nano = Array.from(container.querySelectorAll('[translate="no"]')).map((e) => e.textContent);
    expect(nano).toContain("Gemini Nano ready");
  });
  it("HybridPanel takes no fake prop", () => {
    // @ts-expect-error fake was unused on HybridPanel (P41 minor); ModelStatus carries the "Fake data" pill.
    render(<HybridPanel snap={emptySnapshot({ state: "available" })} fake />);
  });
});

describe("HybridPanel", () => {
  it("text tally: shows text answers by where they ran, even before the router connects", () => {
    const { unmount } = render(<HybridPanel snap={emptySnapshot({ state: "available" })} text={{ device: 2, cloud: 1 }} />);
    expect(screen.getByTestId("text-tally")).toHaveTextContent("2 answers on this laptop · 1 in the cloud");
    unmount();
    render(<HybridPanel snap={connected()} text={{ device: 1, cloud: 0 }} />);
    expect(screen.getByTestId("text-tally")).toHaveTextContent("1 answer on this laptop · 0 in the cloud");
  });
  it("text tally: hidden when no answers yet", () => {
    render(<HybridPanel snap={connected()} text={{ device: 0, cloud: 0 }} />);
    expect(screen.queryByTestId("text-tally")).toBeNull();
  });
  it("disconnected: not-connected copy, no counts", () => {
    render(<HybridPanel snap={emptySnapshot({ state: "available" })} />);
    expect(screen.getByText("Counts appear once the hub is running.")).toBeInTheDocument();
    expect(screen.queryByText(/\d checks on this laptop/)).toBeNull();
    for (const id of ["pool-device", "pool-cloud", "pool-frames"]) expect(screen.getByTestId(id)).toHaveTextContent("–");
  });
  it("starting: says the loop is starting, no model verdict yet", () => {
    const snap = { ...emptySnapshot({ state: "unavailable" as const }), state: "starting" as const };
    render(<><HybridPanel snap={snap} /><ModelStatus snap={snap} /></>);
    expect(screen.getByText("Starting the checks…")).toBeInTheDocument();
    expect(screen.getByText("Looking for Gemini Nano…")).toBeInTheDocument();
    expect(screen.queryByText(/cameras paused/)).toBeNull();
  });
  it("locked / off: no false 'cameras paused' pill, says to reload", () => {
    const { unmount } = render(<ModelStatus snap={{ ...emptySnapshot({ state: "unavailable" }), state: "locked" }} />);
    expect(screen.getByText("Running in another tab")).toBeInTheDocument();
    expect(screen.queryByText(/cameras paused/)).toBeNull();
    unmount();
    render(<ModelStatus snap={{ ...emptySnapshot({ state: "unavailable" }), state: "off", error: "rc down" }} />);
    expect(screen.getByText("Hub didn't start — reload to retry")).toBeInTheDocument();
    expect(screen.queryByText(/cameras paused/)).toBeNull();
  });
  it("connected: counter, and medians that leave out a side with no timing yet", () => {
    render(<HybridPanel snap={connected()} />);
    expect(
      screen.getByText("312 checks on this laptop · 4 double-checks in the cloud · 5 frames left your devices, all with a reason · 1 sound checked in the cloud"),
    ).toBeInTheDocument();
    expect(screen.getByText("Median: 5.4 s on this laptop")).toBeInTheDocument();
    expect(screen.queryByText(/—/)).toBeNull();
  });
  it("without Gemini Nano: no laptop pools, never a 0 → 0 → N story (critique 2026-11-28)", () => {
    const s = connected();
    const { container, rerender } = render(<HybridPanel snap={{ ...s, model: { state: "unavailable" }, state: "paused" }} />);
    expect(screen.queryByTestId("pool-device")).toBeNull();
    expect(container.querySelector(".path-pools")).toBeNull();
    rerender(<HybridPanel snap={{ ...s, model: { state: "unavailable" }, state: "cloud-vision" }} />);
    expect(screen.queryByTestId("pool-device")).toBeNull();
    expect(screen.getByTestId("pool-cloud")).toHaveTextContent("5frames checked in the cloud");
    expect(screen.getByText(/No Gemini Nano here, so each camera sends at most 1 frame every 10 s, 300 a day\./)).toBeInTheDocument();
  });
  it("frames sum confirm, vision and snapshot", () => {
    render(<HybridPanel snap={{ ...connected(), framesUploaded: { confirm: 1, vision: 1, snapshot: 1 } }} />);
    expect(screen.getByText(/3 frames left your devices, all with a reason/)).toBeInTheDocument();
  });
  it("never claims 'all with a reason' when some frames had none", () => {
    render(<HybridPanel snap={{ ...connected(), framesUploadedWithoutCause: 3 }} />);
    expect(
      screen.getByText("312 checks on this laptop · 4 double-checks in the cloud · 5 frames left your devices, 3 without a reason · 1 sound checked in the cloud"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/all with a reason/)).toBeNull();
  });
  it("singular counts read naturally", () => {
    const s = connected();
    render(
      <HybridPanel
        snap={{ ...s, device: { ...s.device, checks: 1 }, cloud: { ...s.cloud, confirmations: 1 }, framesUploaded: { confirm: 1, vision: 0, snapshot: 0 }, audioClipsUploaded: 1 }}
      />,
    );
    expect(
      screen.getByText("1 check on this laptop · 1 double-check in the cloud · 1 frame left your devices, with a reason · 1 sound checked in the cloud"),
    ).toBeInTheDocument();
  });
  it("model states", () => {
    const { rerender } = render(<ModelStatus snap={emptySnapshot({ state: "downloading", progress: 0.42 })} />);
    expect(screen.getByText("Downloading Gemini Nano… 42%")).toBeInTheDocument();
    rerender(<ModelStatus snap={emptySnapshot({ state: "unavailable" })} />);
    expect(screen.getByText("No Gemini Nano in this Chrome")).toBeInTheDocument();
    rerender(<ModelStatus snap={emptySnapshot({ state: "available" })} />);
    expect(screen.getByText("Gemini Nano ready")).toBeInTheDocument();
    rerender(<ModelStatus snap={{ ...connected(), state: "cloud-vision", model: { state: "unavailable" } }} />);
    expect(screen.getByText("Cameras checked in the cloud")).toBeInTheDocument();
  });
  it("fake label", () => {
    const snap = { ...connected(), state: "locked" as const };
    render(<><ModelStatus snap={snap} fake /><HybridPanel snap={snap} /></>);
    expect(screen.getByText("Fake data")).toBeInTheDocument();
  });
  it("details list alert snapshots so the rows add up to the headline", () => {
    render(<HybridPanel snap={{ ...connected(), framesUploaded: { confirm: 3, vision: 2, snapshot: 4 } }} />);
    fireEvent.click(screen.getByRole("button", { name: "How it decided" }));
    const dt = screen.getByText("Alert snapshots sent to phones");
    expect(dt.nextElementSibling?.textContent).toBe("4");
  });
  it("escalation clips appear in the headline only once one left the home", () => {
    const s = connected();
    const { rerender } = render(<HybridPanel snap={{ ...s, videoClipsUploaded: 0 }} />);
    expect(screen.queryByText(/video clip/)).toBeNull();
    rerender(<HybridPanel snap={{ ...s, videoClipsUploaded: 1 }} />);
    // It left the home with the alert; whether a backup contact got it is the escalation's to say.
    expect(screen.getByText(/· 1 video clip left your devices with an alert$/)).toBeInTheDocument();
    expect(screen.queryByText(/backup contact/)).toBeNull();
    rerender(<HybridPanel snap={{ ...s, videoClipsUploaded: 2 }} />);
    expect(screen.getByText(/· 2 video clips left your devices with alerts$/)).toBeInTheDocument();
  });
  it("details list the video clips uploaded with alerts", () => {
    render(<HybridPanel snap={{ ...connected(), videoClipsUploaded: 2 }} />);
    fireEvent.click(screen.getByRole("button", { name: "How it decided" }));
    expect(screen.getByText("Video clips uploaded with alerts").nextElementSibling?.textContent).toBe("2");
  });
  it("pools show grouped counts", () => {
    render(<HybridPanel snap={{ ...connected(), device: { ...connected().device, checks: 1284 }, cloud: { ...connected().cloud, confirmations: 6 }, framesUploaded: { confirm: 2, vision: 1, snapshot: 1 } }} />);
    expect(screen.getByTestId("pool-device")).toHaveTextContent("1,284");
    expect(screen.getByTestId("pool-cloud")).toHaveTextContent("6");
    expect(screen.getByTestId("pool-frames")).toHaveTextContent("4");
  });
  it("frames without a reason use warn wording in the third pool", () => {
    render(<HybridPanel snap={{ ...connected(), framesUploadedWithoutCause: 3 }} />);
    const label = screen.getByTestId("pool-frames").querySelector(".pool-label");
    expect(label).toHaveTextContent("3 without a reason");
    expect(label).toHaveClass("warn");
  });
  it("model pill: glowing dot only when Nano is ready", () => {
    const { container, rerender } = render(<ModelStatus snap={emptySnapshot({ state: "available" })} />);
    expect(container.querySelector(".glow-static")).not.toBeNull();
    rerender(<ModelStatus snap={emptySnapshot({ state: "unavailable" })} />);
    expect(container.querySelector(".glow-static")).toBeNull();
  });
  it("details toggle shows the last 10 decisions", () => {
    render(<HybridPanel snap={connected()} />);
    const btn = screen.getByRole("button", { name: "How it decided" });
    expect(btn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(btn);
    expect(btn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByTestId("decision-row")).toHaveLength(10);
    expect(screen.getByText(/false alarms avoided/i)).toBeInTheDocument();
  });
  it("is titled and its table speaks plain words under named columns (P78)", () => {
    render(<HybridPanel snap={connected()} />);
    expect(screen.getByRole("heading", { name: "Where it was decided" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "How it decided" }));
    const heads = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(heads).toEqual(["Time", "Where", "What", "Camera", "Result", "Took"]);
    for (const row of screen.getAllByTestId("decision-row")) expect(row.textContent).not.toMatch(/frame-check|no-match|on-device/);
  });
  it("details label spacing and the cloud limit apart (P80)", () => {
    const s = connected();
    const spaced: HubDecision = { at: 2000, where: "cloud", kind: "vision", sourceName: "Kitchen cam", room: "Kitchen", ruleIds: [], outcome: "capped", latencyMs: null, framesSent: 0 };
    render(<HybridPanel snap={{ ...s, cloud: { ...s.cloud, spaced: 7, capped: 2 }, recent: [spaced, ...s.recent] }} />);
    fireEvent.click(screen.getByRole("button", { name: "How it decided" }));
    expect(screen.getByText("Frames held back: one per camera every 10 s").nextElementSibling).toHaveTextContent(/^7$/);
    expect(screen.getByText("Frames not sent: daily cloud limit reached or cloud paused").nextElementSibling).toHaveTextContent(/^2$/);
    expect(screen.queryByText(/over the cloud limit/i)).toBeNull();
    const row = screen.getAllByTestId("decision-row")[0];
    expect(row).toHaveTextContent("Held back (one frame per 10 s)");
    expect(row).toHaveTextContent("Not sent");
    expect(row).not.toHaveTextContent(/over the cloud limit/i);
  });
  it("a capped confirm row names the limit and says on-device (P66)", () => {
    const s = connected();
    const capped: HubDecision = { at: 2000, where: "cloud", kind: "confirm", sourceName: "Kitchen cam", room: "Kitchen", ruleIds: ["r1"], outcome: "undecided", latencyMs: null, reason: "daily cloud cap", framesSent: 0 };
    render(<HybridPanel snap={{ ...s, recent: [capped, ...s.recent] }} />);
    fireEvent.click(screen.getByRole("button", { name: "How it decided" }));
    const row = screen.getAllByTestId("decision-row")[0];
    expect(row).toHaveTextContent("Cloud limit reached");
    expect(row).toHaveTextContent("This laptop");
    expect(row).not.toHaveTextContent("undecided");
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
  it("renders a tile extra (P84 demo shuffle) in the title row", () => {
    tile(view("live"), { extra: <button>Shuffle clip</button> });
    expect(screen.getByRole("button", { name: "Shuffle clip" }).closest(".tile-title")).not.toBeNull();
  });
  it("badge tooltip is a readable sentence, not the raw code (P66)", () => {
    tile(view("live"));
    expect(screen.getByText("On this laptop")).toHaveAttribute("title", "Checked by Gemini Nano on this laptop.");
  });
  it("live: name, room, verdict, badge", () => {
    tile(view("live", {}, { name: "Sofa cam" }));
    expect(screen.getByText("Sofa cam")).toBeInTheDocument();
    expect(screen.getByText("Kitchen")).toBeInTheDocument();
    expect(screen.getByText("✓ Nothing to report")).toBeInTheDocument();
    expect(screen.getByText("On this laptop")).toHaveClass("where-device");
  });
  it("cloud badge reads 'Cloud confirmed' in cloud colours", () => {
    tile(view("live"), { verdict: { ...verdict, badge: "cloud ✓" } });
    expect(screen.getByText("Cloud confirmed")).toHaveClass("where-cloud");
  });
  it("a fire confirm skipped at the cloud limit reads 'On this laptop', never 'Cloud didn't answer' (P63)", () => {
    const capped: HubDecision = {
      at: 100, where: "cloud", kind: "confirm", sourceId: "s1", sourceName: "Kitchen cam", room: "Kitchen",
      ruleIds: ["r1"], outcome: "undecided", latencyMs: null, framesSent: 0, reason: "daily cloud cap",
    };
    const v = tileVerdict({ id: "s1", name: "Kitchen cam", room: "Kitchen" }, [capped], [], new Map([["r1", rule()]]));
    tile(view("live"), { verdict: v });
    expect(screen.getByText("Cloud limit reached, alert sent on-device")).toBeInTheDocument();
    expect(screen.getByText("On this laptop")).toHaveClass("where-device");
    expect(screen.queryByText("Cloud didn't answer")).toBeNull();
  });
  it("awake adds .awake", () => {
    tile(view("live"), { awake: true });
    expect(screen.getByRole("article")).toHaveClass("awake");
  });
  it("calm: identity row (room, name, ⋯), then a verdict line with the where-badge (P91 critique #1)", () => {
    tile(view("live", {}, { name: "Sofa cam" }));
    const title = screen.getByRole("article").querySelector(".tile-title")!;
    expect(title).toHaveTextContent("Kitchen");
    expect(title).toHaveTextContent("Sofa cam");
    expect(title.querySelector('[aria-label="Camera options"]')).not.toBeNull();
    expect(title).not.toHaveTextContent("Nothing to report");
    const line = screen.getByRole("article").querySelector(".tile-verdict-line")!;
    expect(line).toHaveTextContent("✓ Nothing to report");
    expect(line).toHaveTextContent("On this laptop");
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    expect(document.querySelector(".tile-alarm-band")).toBeNull();
  });
  it("polish: a Not watching badge is not repeated by a timeless verdict ('Paused') below it (P91)", () => {
    const off = { badge: { kind: "off" as const, reason: "Checks paused" as const }, chips: [] };
    tile(view("live"), { badges: off, verdict: { text: "Paused", tone: "muted", badge: null, at: null, lastCheckFailed: false } });
    expect(screen.getByRole("article").querySelector(".tile-verdict")).toBeNull();
    cleanup();
    // A verdict with a time is news (what the last check said), so it stays.
    tile(view("live"), { badges: off, verdict: { ...verdict, at: Date.now() - 4000 } });
    expect(screen.getByRole("article").querySelector(".tile-verdict")).toHaveTextContent("Nothing to report");
  });
  it("a name that only repeats the room is left out (P91 critique, minor)", () => {
    tile(view("live"));
    expect(screen.getByRole("article").querySelector(".tile-title")).not.toHaveTextContent("Kitchen cam");
    expect(screen.getByRole("article")).toHaveAttribute("aria-label", "Kitchen cam, Kitchen");
  });
  it("the badge row sits under the identity row; on an alarm, under the answers (P91)", () => {
    const badges = { badge: { kind: "ready" as const }, chips: [{ ruleId: "cat", label: "Cat on counter", name: "Cat", severity: "info" as const, state: "idle" as const, cooldownLeft: null }] };
    tile(view("live"), { badges });
    expect(screen.getByRole("list", { name: "Rules on this camera" })).toBeInTheDocument();
    cleanup();
    const alarm = { at: null, answering: false, siren: false, onAnswer: noop, onStopSiren: noop };
    const crit = { badge: { kind: "alert" as const, severity: "critical" as const, label: "Unattended fire" }, chips: [] };
    tile(view("live"), { alert: "critical", alarm, badges: crit, verdict: { ...verdict, text: "⚠ Unattended fire", tone: "critical" } });
    const seen = screen.getByRole("button", { name: "Seen it" });
    const status = document.querySelector(".card-status")!;
    expect(seen.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("critical: a red band across the video says what and when; the where-badge stays below (P78, P91 critique #4)", () => {
    const v: TileVerdict = { text: "⚠ Unattended fire", tone: "critical", badge: "cloud ✓", at: Date.now() - 2000, lastCheckFailed: false };
    render(<SourceTile view={view("live")} verdict={v} alert="critical" onRetry={noop} onPickFile={noop} onRemove={noop} />);
    const band = document.querySelector(".tile-alarm-band");
    expect(band).not.toBeNull();
    // One clock for band and event row ("just now", then HH:MM), and the same drawn triangle as the events.
    expect(band!.textContent).toBe("Unattended fire · just now");
    // The separator wraps with the part after it, never left hanging at a line end.
    expect([...band!.querySelectorAll(".band-part")].map((p) => p.textContent)).toEqual(["Unattended fire", "· just now"]);
    expect(band!.querySelector(".sev-mark")).not.toBeNull();
    expect(band).toHaveAttribute("role", "alert");
    expect(screen.getByRole("article").querySelector(".tile-title")).not.toHaveTextContent("Unattended fire");
  });
  it("a critical alert rings and pulses, and is never awake", () => {
    tile(view("live"), { awake: true, alert: "critical" });
    const a = screen.getByRole("article");
    expect(a).toHaveClass("alert-critical", "alarm-pulse");
    expect(a).not.toHaveClass("awake");
  });
  it("kind icon is drawn SVG, not emoji", () => {
    tile(view("live"));
    expect(screen.getByRole("article").querySelector(".tile-title svg[aria-hidden='true']")).not.toBeNull();
    expect(screen.queryByText("📷")).toBeNull();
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
    fireEvent.click(screen.getByRole("button", { name: "Camera options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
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

function phone(p: { everLive?: boolean; waitingSince?: number | null; ping?: () => Promise<number>; rtt?: number | null } = {}) {
  const s = new WebRtcSource(
    { id: "p1", name: "Porch phone", room: "Porch", kind: "webrtc", modalities: ["video", "audio"] },
    { signaling: {} as never, createPeer: vi.fn(), canAnswer: () => false },
  );
  vi.spyOn(s, "everLive").mockReturnValue(p.everLive ?? false);
  vi.spyOn(s, "waitingSince").mockReturnValue(p.waitingSince ?? null);
  vi.spyOn(s, "lastRttMs").mockReturnValue(p.rtt ?? null);
  if (p.ping) vi.spyOn(s, "ping").mockImplementation(p.ping);
  return s;
}
const phoneView = (status: LiveSourceStatus, s: WebRtcSource): HubSourceView => ({ ...view(status), source: s });

describe("phone tile", () => {
  const NOW = 1_000_000;
  it("says what a phone is doing while it is not live", () => {
    expect(phoneStatusText(phoneView("starting", phone()), NOW)).toBe("Waiting for phone");
    expect(phoneStatusText(phoneView("idle", phone({ everLive: true, waitingSince: NOW - 10_000 })), NOW)).toBe("Reconnecting…");
    expect(phoneStatusText(phoneView("starting", phone({ everLive: true, waitingSince: NOW - 31_000 })), NOW)).toBe("Phone disconnected");
    expect(phoneStatusText(phoneView("ended", phone({ everLive: true, waitingSince: null })), NOW)).toBe("Reconnecting…");
    expect(phoneStatusText(phoneView("idle", phone({ everLive: true, waitingSince: NOW - 1 })), NOW)).toBe("Reconnecting…");
    expect(phoneStatusText(phoneView("starting", phone({ everLive: true, waitingSince: NOW - 29_999 })), NOW)).toBe("Reconnecting…");
    expect(phoneStatusText(phoneView("starting", phone({ everLive: true, waitingSince: NOW - 30_000 })), NOW)).toBe("Phone disconnected");
    expect(phoneStatusText(phoneView("live", phone()), NOW)).toBeNull();
    expect(phoneStatusText(view("starting"), NOW)).toBeNull();
  });
  it("shows those texts on the tile instead of Connecting…", () => {
    const { unmount } = tile(phoneView("starting", phone()), { now: NOW });
    expect(screen.getByText("Waiting for phone")).toBeInTheDocument();
    expect(screen.queryByText("Connecting…")).toBeNull();
    unmount();
    const b = tile(phoneView("starting", phone({ everLive: true, waitingSince: NOW - 10_000 })), { now: NOW });
    expect(screen.getByText("Reconnecting…")).toBeInTheDocument();
    b.unmount();
    tile(phoneView("starting", phone({ everLive: true, waitingSince: NOW - 31_000 })), { now: NOW });
    expect(screen.getByText("Phone disconnected")).toBeInTheDocument();
  });
  it("ended: says reconnecting and has no Reconnect button", () => {
    tile(phoneView("ended", phone({ everLive: true })), { now: NOW });
    expect(screen.getByText("Reconnecting…")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reconnect" })).toBeNull();
  });
  it("live: Ping shows the round trip", async () => {
    tile(phoneView("live", phone({ ping: async () => 42 })));
    fireEvent.click(screen.getByRole("button", { name: "Ping" }));
    expect(await screen.findByText("Ping 42 ms")).toBeInTheDocument();
  });
  it("live: a failed ping says so", async () => {
    tile(phoneView("live", phone({ ping: async () => Promise.reject(new Error("phone not connected")) })));
    fireEvent.click(screen.getByRole("button", { name: "Ping" }));
    expect(await screen.findByText("Ping failed: phone not connected")).toBeInTheDocument();
  });
  it("Show QR opens the pairing code for this phone", async () => {
    const seen: string[] = [];
    const { container } = tile(phoneView("starting", phone()), { hid: "h1", origin: "https://hub.test", toDataUrl: async (t: string) => (seen.push(t), "data:image/png;base64,AAAA"), mintCode: null });
    fireEvent.click(screen.getByRole("button", { name: "Camera options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Show QR" }));
    await waitFor(() => expect(container.querySelector("img")).not.toBeNull());
    expect(seen).toContain("https://hub.test/node?hid=h1&source=p1");
  });
  it("Show QR links to VITE_JOIN_ORIGIN when set (the hub itself stays on localhost)", async () => {
    vi.stubEnv("VITE_JOIN_ORIGIN", "http://192.168.1.20:5173");
    const seen: string[] = [];
    tile(phoneView("starting", phone()), { hid: "h1", toDataUrl: async (t: string) => (seen.push(t), "data:image/png;base64,AAAA"), mintCode: null });
    fireEvent.click(screen.getByRole("button", { name: "Camera options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Show QR" }));
    await waitFor(() => expect(seen).toContain("http://192.168.1.20:5173/node?hid=h1&source=p1"));
    vi.unstubAllEnvs();
  });
});

describe("AddSourcePanel phone camera", () => {
  afterEach(() => vi.unstubAllEnvs());
  const manager = () => ({ addLocal: vi.fn(), addFile: vi.fn(), addWebRtc: vi.fn(async () => ({ id: "ph1" }) as never) });
  type PanelOpts = { canPairPhone?: boolean; onClose?: () => void; statusOf?: (id: string) => LiveSourceStatus | undefined };
  const panelEl = (m: ReturnType<typeof manager>, p: PanelOpts = {}) => (
    <AddSourcePanel
      manager={m as never}
      hid="h1"
      canPairPhone={p.canPairPhone ?? true}
      toDataUrl={async () => "data:image/png;base64,AAAA"}
      mintCode={null}
      statusOf={p.statusOf}
      onAdded={noop}
      onError={noop}
      onClose={p.onClose ?? noop}
    />
  );
  const panel = (m: ReturnType<typeof manager>, p: PanelOpts = {}) => render(panelEl(m, p));
  const pickPhone = () => {
    fireEvent.click(screen.getByRole("button", { name: /^A phone/ }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Porch phone" } });
    fireEvent.change(screen.getByLabelText("Room"), { target: { value: "Porch" } });
    fireEvent.click(screen.getByRole("button", { name: "Add camera" }));
  };
  it("adds a phone, then shows the QR code with steps until Done (P78)", async () => {
    const m = manager();
    const onClose = vi.fn();
    panel(m, { onClose });
    pickPhone();
    expect(await screen.findByAltText("QR code to pair a phone")).toBeInTheDocument();
    expect(m.addWebRtc).toHaveBeenCalledWith({ name: "Porch phone", room: "Porch" });
    expect(screen.getByRole("heading", { name: "Pair a phone: Porch" })).toBeInTheDocument();
    const steps = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(steps).toEqual([
      "Open the camera app on the phone.",
      "Scan this code.",
      "Tap Start and stand the phone facing the room.",
    ]);
    expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
    expect(screen.queryByText(`${location.origin}/node?hid=h1&source=ph1`)).toBeNull();
    expect(screen.getByText("Waiting for the phone…")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalled();
  });
  it("the QR carries the VITE_JOIN_ORIGIN link when set", async () => {
    vi.stubEnv("VITE_JOIN_ORIGIN", "http://192.168.1.20:5173/");
    const seen: string[] = [];
    render(
      <AddSourcePanel
        manager={manager() as never}
        hid="h1"
        canPairPhone
        toDataUrl={async (t) => (seen.push(t), "data:image/png;base64,AAAA")}
        mintCode={null}
        onAdded={noop}
        onError={noop}
        onClose={noop}
      />,
    );
    pickPhone();
    await screen.findByAltText("QR code to pair a phone");
    expect(seen).toContain("http://192.168.1.20:5173/node?hid=h1&source=ph1");
  });
  it("says Phone connected — watching once the paired source is live", async () => {
    const m = manager();
    const r = panel(m, { statusOf: () => "starting" });
    pickPhone();
    expect(await screen.findByText("Waiting for the phone…")).toBeInTheDocument();
    r.rerender(panelEl(m, { statusOf: (id) => (id === "ph1" ? "live" : "starting") }));
    expect(screen.getByText("Phone connected — watching")).toBeInTheDocument();
    expect(screen.queryByText("Waiting for the phone…")).toBeNull();
  });
  it("is disabled for a guest household", () => {
    panel(manager(), { canPairPhone: false });
    expect(screen.getByRole("button", { name: /^A phone/ })).toBeDisabled();
    expect(screen.getByText("Sign in with Google to pair a phone.")).toBeInTheDocument();
  });
});

describe("EventTimeline, one fire one alarm (critique 2026-11-28)", () => {
  it("hides a people-present fire that an unattended fire took over, and says when it began", () => {
    const attended = event({ id: "a", ruleId: "fire-attended", ruleName: "Fire or smoke (people present)", severity: "warning", createdAt: Timestamp.fromMillis(Date.now() - 180_000) });
    const unattended = event({ id: "u", ruleId: "unattended-fire", createdAt: Timestamp.fromMillis(Date.now() - 10_000) });
    render(<EventTimeline state={{ status: "ready", events: [unattended, attended] }} rules={new Map()} superseded={new Map([["a", unattended]])} />);
    expect(screen.queryByText("Fire or smoke (people present)")).toBeNull();
    expect(screen.getByText("Unattended fire")).toBeInTheDocument();
    expect(screen.getByText(/^Began at \d\d:\d\d with people in the room\.$/)).toBeInTheDocument();
  });
  it("has no ⓘ: the numbers live on the status strip", () => {
    render(<EventTimeline state={{ status: "ready", events: [] }} rules={new Map()} />);
    expect(screen.queryByRole("button", { name: "Where it was decided" })).toBeNull();
  });
});

describe("EventTimeline", () => {
  const rules = new Map([["r1", rule({ confirmInCloud: true })]]);
  it("loading and empty", () => {
    const { rerender } = render(<EventTimeline state={{ status: "loading" }} rules={rules} />);
    expect(screen.getByText("Loading events…")).toBeInTheDocument();
    rerender(<EventTimeline state={{ status: "ready", events: [] }} rules={rules} />);
    expect(screen.getByText("No events yet.")).toBeInTheDocument();
    expect(screen.getByText("When a rule matches, it shows up here.")).toBeInTheDocument();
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
    expect(screen.getByText("Cloud confirmed")).toHaveClass("where-badge", "where-cloud");
    expect(screen.getByText("Cloud didn't answer")).toHaveClass("where-badge", "where-cloud");
    expect(screen.queryByText("on-device → cloud confirmed")).toBeNull();
    expect(screen.getAllByText("Smoke near the stove")).toHaveLength(2);
    expect(screen.getByText("just now")).toBeInTheDocument();
    expect(screen.getByText("Marked false alarm")).toBeInTheDocument();
  });
  it("keeps the detailed path for pending, dismissed and fail-open, with an accessible severity marker", () => {
    const { container } = render(
      <EventTimeline
        state={{ status: "ready", events: [event({ id: "p", status: "pending" }), event({ id: "d", status: "dismissed" }), event({ id: "f" })] }}
        rules={rules}
      />,
    );
    expect(screen.getByText("on-device → checking in the cloud…")).toBeInTheDocument();
    expect(screen.getByText("on-device → cloud said no (false alarm avoided)")).toBeInTheDocument();
    expect(screen.getByText("on-device → cloud didn't answer, alert sent anyway")).toBeInTheDocument();
    expect(container.querySelectorAll('.event-sev[aria-label="critical"]')).toHaveLength(3);
    expect(screen.queryByText("▲")).toBeNull();
  });
  it("names a paused cloud check instead of 'didn't answer' (P62)", () => {
    render(<EventTimeline state={{ status: "ready", events: [event({ id: "s", cloud: null, status: "confirmed", cloudSkipped: "paused" })] }} rules={rules} />);
    expect(screen.getByText("on-device → cloud AI paused, alert sent anyway")).toBeInTheDocument();
    expect(screen.queryByText(/didn't answer/i)).toBeNull();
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

describe("PairPhoneQr copy", () => {
  const url = "http://192.168.1.20:5173/node?hid=h1&source=p1";
  const withClipboard = (value: unknown) => {
    const before = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { value, configurable: true });
    return () => {
      if (before) Object.defineProperty(navigator, "clipboard", before);
      else delete (navigator as { clipboard?: unknown }).clipboard;
    };
  };
  const qr = () => render(<PairPhoneQr url={url} toDataUrl={async () => "data:image/png;base64,AAAA"} mintCode={null} />);
  it("never prints the long link (P78)", () => {
    qr();
    expect(screen.queryByText(url)).toBeNull();
  });
  it("copies the link", async () => {
    const writeText = vi.fn(async () => {});
    const restore = withClipboard({ writeText });
    try {
      qr();
      fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
      expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
      expect(writeText).toHaveBeenCalledWith(url);
    } finally {
      restore();
    }
  });
  it("says so when there is no clipboard (insecure page)", async () => {
    const restore = withClipboard(undefined);
    try {
      qr();
      fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
      expect(await screen.findByText("Couldn't copy. Select the link:")).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Pairing link" })).toHaveValue(url);
    } finally {
      restore();
    }
  });
  it("says so when writing to the clipboard is refused", async () => {
    const restore = withClipboard({ writeText: vi.fn(async () => Promise.reject(new Error("denied"))) });
    try {
      qr();
      fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
      expect(await screen.findByText("Couldn't copy. Select the link:")).toBeInTheDocument();
      expect(screen.getByRole("textbox", { name: "Pairing link" })).toHaveValue(url);
    } finally {
      restore();
    }
  });
});
