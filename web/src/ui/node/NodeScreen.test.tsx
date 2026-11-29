import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { THEME_KEY, applyThemeChoice } from "../shell/theme";
import type { User } from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../../auth/AuthProvider";
import type { NodeSession, NodeState } from "../../sources/webrtc";
import { loadPairing, savePairing } from "../../sources/webrtc/pairing";
import type { SoundPlayer } from "../../actions/player";
import type { Handler } from "../../sources/webrtc/commands";
import { NodeScreen } from "./NodeScreen";

vi.mock("../../firebase/app", () => ({ db: {}, storageEmulatorOrigin: () => null }));

const auth = { user: { uid: "u1" } as User, loading: false };

function fakeSession() {
  let st: NodeState = "idle";
  let ping: number | null = null;
  const stateCbs = new Set<(s: NodeState, e?: string) => void>();
  const pingCbs = new Set<() => void>();
  const streamCbs = new Set<(m: MediaStream) => void>();
  const set = (n: NodeState, e?: string) => {
    st = n;
    stateCbs.forEach((cb) => cb(n, e));
  };
  const s = {
    start: vi.fn(async () => {
      set("connecting");
      return {} as MediaStream;
    }),
    stop: vi.fn(async () => set("idle")),
    state: () => st,
    onState: (cb: (s: NodeState, e?: string) => void) => (stateCbs.add(cb), () => stateCbs.delete(cb)),
    lastPingAt: () => ping,
    onPing: (cb: () => void) => (pingCbs.add(cb), () => pingCbs.delete(cb)),
    stream: () => null,
    onStream: (cb: (m: MediaStream) => void) => (streamCbs.add(cb), () => streamCbs.delete(cb)),
  };
  return {
    emitStream: (m: MediaStream) => streamCbs.forEach((cb) => cb(m)),
    session: s as unknown as NodeSession,
    s,
    emit: set,
    ping: (at: number) => {
      ping = at;
      pingCbs.forEach((cb) => cb());
    },
  };
}

const source = async () => ({ name: "Kitchen cam", room: "Kitchen" });

type Deps = NonNullable<Parameters<typeof NodeScreen>[0]>["deps"];

function setup(url: string, deps: Deps) {
  return render(
    <AuthProvider value={auth}>
      <MemoryRouter initialEntries={[url]}>
        <NodeScreen deps={deps} />
      </MemoryRouter>
    </AuthProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe("NodeScreen", () => {
  it("unpaired: three steps in today's words, no drawn phone (P78)", () => {
    const { container } = setup("/node", { session: () => fakeSession().session, readSource: source });
    expect(screen.getByRole("heading", { name: "Use this phone as a camera" })).toBeInTheDocument();
    const steps = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(steps).toHaveLength(3);
    expect(steps[0]).toContain("+ Add a camera");
    expect(steps[0]).toContain("A phone");
    expect(screen.queryByText(/Camera node/)).toBeNull();
    expect(container.querySelector(".node-art")).toBeNull();
  });

  it("heads the screen with the room name and the camera under it", async () => {
    setup("/node?hid=h1&source=s1", { session: () => fakeSession().session, readSource: source });
    expect(await screen.findByRole("heading", { level: 1, name: "Kitchen" })).toBeInTheDocument();
    expect(screen.getByText("Kitchen cam")).toBeInTheDocument();
  });

  it("only the live preview breathes", async () => {
    const f = fakeSession();
    const { container } = setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByRole("heading", { name: "Kitchen" });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await screen.findByText("Connecting…");
    expect(container.querySelector(".node-preview")).not.toHaveClass("awake");
    act(() => f.emit("live"));
    expect(container.querySelector(".node-preview")).toHaveClass("awake");
    act(() => f.emit("reconnecting"));
    expect(container.querySelector(".node-preview")).not.toHaveClass("awake");
  });

  it("saves pairing params from the URL", async () => {
    setup("/node?hid=h1&source=s1", { session: () => fakeSession().session, readSource: source });
    await screen.findByRole("heading", { name: "Kitchen" });
    expect(loadPairing()).toEqual({ hid: "h1", sourceId: "s1" });
  });

  it("falls back to the stored pairing", async () => {
    savePairing({ hid: "h2", sourceId: "s2" });
    const readSource = vi.fn(source);
    setup("/node", { session: () => fakeSession().session, readSource });
    await screen.findByRole("heading", { name: "Kitchen" });
    expect(readSource).toHaveBeenCalledWith({ hid: "h2", sourceId: "s2" });
  });

  it("explains a different account", async () => {
    setup("/node?hid=h1&source=s1", { session: () => fakeSession().session, readSource: async () => "denied" });
    expect(await screen.findByText("This phone is signed in to a different account than the hub.")).toBeInTheDocument();
    expect(screen.getByRole("alert").textContent).toContain("different account");
  });

  it("offers to forget a removed camera", async () => {
    setup("/node?hid=h1&source=s1", { session: () => fakeSession().session, readSource: async () => "missing" });
    expect(await screen.findByText("This camera was removed on the hub.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Forget" }));
    expect(loadPairing()).toBeNull();
    expect(screen.getByRole("heading", { name: "Use this phone as a camera" })).toBeInTheDocument();
  });

  it("shows a retry when the camera cannot be loaded", async () => {
    const readSource = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ name: "Kitchen cam", room: "Kitchen" });
    setup("/node?hid=h1&source=s1", { session: () => fakeSession().session, readSource });
    expect(await screen.findByText("Couldn't load this camera: offline")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByRole("heading", { name: "Kitchen" });
  });

  it("starts the rear camera by default and the front when chosen", async () => {
    const f = fakeSession();
    setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByRole("heading", { name: "Kitchen" });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(f.s.start).toHaveBeenCalledWith("rear"));
    fireEvent.click(await screen.findByRole("button", { name: "Stop" }));
    await waitFor(() => expect(f.s.stop).toHaveBeenCalled());
    fireEvent.click(await screen.findByLabelText("Front"));
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(f.s.start).toHaveBeenLastCalledWith("front"));
  });

  it("live: full screen with the room, Watching and Stop; the header steps aside (P78)", async () => {
    const f = fakeSession();
    const { container } = setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByRole("heading", { name: "Kitchen" });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    act(() => f.emit("live"));
    const live = container.querySelector(".node-running")!;
    expect(live).not.toBeNull();
    expect(live).toHaveTextContent("Kitchen");
    expect(live).toHaveTextContent("Watching");
    expect(live).toContainElement(screen.getByRole("button", { name: "Stop" }));
    expect(document.documentElement.dataset.fullscreen).toBe("node");
    expect(document.documentElement.dataset.theme).toBe("dark");
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(document.documentElement.dataset.fullscreen).toBeUndefined());
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it("Stop brings back a saved Light choice (P90)", async () => {
    localStorage.setItem(THEME_KEY, "light");
    document.head.innerHTML = '<meta name="theme-color" content="#f6ecd9">';
    applyThemeChoice("light");
    const html = document.documentElement;
    const bar = () => document.querySelector('meta[name="theme-color"]')?.getAttribute("content");
    const f = fakeSession();
    setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByRole("heading", { name: "Kitchen" });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    act(() => f.emit("live"));
    // Dark all through while live (final review): native controls and the browser bar too.
    expect(html.dataset.theme).toBe("dark");
    expect(html.style.colorScheme).toBe("dark");
    expect(bar()).toBe("#1b1510");
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(html.dataset.fullscreen).toBeUndefined());
    expect(html.dataset.theme).toBe("light");
    expect(html.style.colorScheme).toBe("light");
    expect(bar()).toBe("#f6ecd9");
    document.head.innerHTML = "";
  });

  it("a theme chosen in another tab waits until Stop (P90)", async () => {
    const f = fakeSession();
    setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByRole("heading", { name: "Kitchen" });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    act(() => f.emit("live"));
    act(() => {
      localStorage.setItem(THEME_KEY, "light");
      applyThemeChoice("light"); // what useThemeChoice's storage listener does
    });
    expect(document.documentElement.dataset.theme).toBe("dark");
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(document.documentElement.dataset.fullscreen).toBeUndefined());
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("dims to a night light when untouched; a tap or a status change wakes it (P78)", async () => {
    const f = fakeSession();
    const { container } = setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source, dimAfterMs: 40 });
    await screen.findByRole("heading", { name: "Kitchen" });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    act(() => f.emit("live"));
    await waitFor(() => expect(container.querySelector(".night-light")).not.toBeNull());
    expect(container.querySelector(".night-light")).toHaveTextContent("Watching the kitchen · tap to wake");
    // A tap: pointerdown keeps the overlay (so the click can't reach Stop under it); its click wakes (final review I3).
    fireEvent.pointerDown(container.querySelector(".night-light")!);
    expect(container.querySelector(".night-light")).not.toBeNull();
    fireEvent.click(container.querySelector(".night-light")!);
    expect(container.querySelector(".night-light")).toBeNull();
    await waitFor(() => expect(container.querySelector(".night-light")).not.toBeNull());
    act(() => f.emit("reconnecting"));
    expect(container.querySelector(".night-light")).toBeNull();
  });

  it("shows status, wake lock and last ping while running", async () => {
    const f = fakeSession();
    setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByRole("heading", { name: "Kitchen" });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await screen.findByText("Connecting…");
    act(() => f.emit("live"));
    expect(screen.getByText("Watching")).toHaveClass("pill", "node-live");
    expect(screen.getByText(/Screen may turn off/)).toBeInTheDocument(); // jsdom has no wakeLock
    act(() => f.ping(Date.now()));
    expect(screen.getByText(/Last ping \d+ s ago/)).toBeInTheDocument();
    act(() => f.emit("hub-not-answering"));
    expect(screen.getByText("Hub not answering")).toBeInTheDocument();
    act(() => f.emit("reconnecting"));
    expect(screen.getByText("Reconnecting…")).toBeInTheDocument();
  });

  it("explains when it can't reach the hub, and keeps Stop", async () => {
    const f = fakeSession();
    setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByRole("heading", { name: "Kitchen" });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await screen.findByText("Connecting…");
    act(() => f.emit("cant-connect"));
    expect(screen.getByRole("status")).toHaveTextContent("Can't reach the hub");
    expect(
      screen.getByText(
        "The hub answered, but no network path between this phone and the hub works. Try: make sure both have internet, switch this phone between Wi-Fi and mobile data, and keep the hub tab open. On Android, turn Chrome's Nearby devices permission off and on again (Settings → Apps → Chrome → Permissions), then come back here and tap Start. Still trying…",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    act(() => f.emit("live"));
    expect(screen.queryByText(/no network path/)).not.toBeInTheDocument();
  });

  it("says another phone took over and allows starting again", async () => {
    const f = fakeSession();
    setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByRole("heading", { name: "Kitchen" });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await screen.findByText("Connecting…");
    act(() => f.emit("taken-over"));
    expect(screen.getByText("Another phone took over this camera")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
  });

  it("shows an error and allows starting again", async () => {
    const f = fakeSession();
    setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByRole("heading", { name: "Kitchen" });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await screen.findByText("Connecting…");
    act(() => f.emit("error", "Permission denied"));
    expect(screen.getByText("Something went wrong: Permission denied")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
  });

  it("does not show an error when Stop supersedes a pending start", async () => {
    const f = fakeSession();
    let reject: (e: Error) => void = () => {};
    f.s.start.mockImplementationOnce(() => {
      f.emit("connecting");
      return new Promise<MediaStream>((_, rej) => (reject = rej));
    });
    setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByRole("heading", { name: "Kitchen" });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.click(await screen.findByRole("button", { name: "Stop" }));
    await act(async () => reject(new Error("start superseded")));
    expect(screen.queryByText(/Something went wrong/)).toBeNull();
    expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
  });

  it("does not warn about the screen while the wake lock is being requested", async () => {
    const f = fakeSession();
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: () => new Promise(() => {}) } });
    setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByRole("heading", { name: "Kitchen" });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await screen.findByText("Keeping screen on…");
    expect(screen.queryByText(/Screen may turn off/)).toBeNull();
    delete (navigator as unknown as { wakeLock?: unknown }).wakeLock;
  });

  it("URL params beat a stored pairing and are saved", async () => {
    savePairing({ hid: "old", sourceId: "old" });
    const readSource = vi.fn(source);
    setup("/node?hid=h1&source=s1", { session: () => fakeSession().session, readSource });
    await screen.findByRole("heading", { name: "Kitchen" });
    expect(readSource).toHaveBeenCalledWith({ hid: "h1", sourceId: "s1" });
    expect(loadPairing()).toEqual({ hid: "h1", sourceId: "s1" });
  });

  it("remembers node as the last mode", () => {
    setup("/node", { session: () => fakeSession().session, readSource: source });
    expect(localStorage.getItem("hearthguard.lastMode")).toBe("node");
  });

  it("lets a different-account phone forget the pairing", async () => {
    setup("/node?hid=h1&source=s1", { session: () => fakeSession().session, readSource: async () => "denied" });
    fireEvent.click(await screen.findByRole("button", { name: "Forget" }));
    expect(loadPairing()).toBeNull();
  });

  it("follows the session's stream in the self-preview", async () => {
    const f = fakeSession();
    setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByRole("heading", { name: "Kitchen" });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await screen.findByText("Connecting…");
    const video = document.querySelector("video") as HTMLVideoElement;
    const a = { id: "a" } as unknown as MediaStream;
    const b = { id: "b" } as unknown as MediaStream;
    act(() => f.emitStream(a));
    expect(video.srcObject).toBe(a);
    act(() => f.emitStream(b));
    expect(video.srcObject).toBe(b);
  });

  it("stops the session on unmount", async () => {
    const f = fakeSession();
    const { unmount } = setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByRole("heading", { name: "Kitchen" });
    unmount();
    expect(f.s.stop).toHaveBeenCalled();
  });
});

describe("NodeScreen sounds", () => {
  it("unlocks the player on Start and shows the last played sound", async () => {
    const f = fakeSession();
    let handlers: Record<string, Handler> = {};
    const player = {
      unlock: vi.fn(async () => {}),
      play: vi.fn(async () => ({ result: "played" as const, durationMs: 900 })),
    } as unknown as SoundPlayer;
    setup("/node?hid=h1&source=s1", {
      session: (_p, h) => ((handlers = h), f.session),
      readSource: source,
      player,
    });
    await screen.findByRole("heading", { name: "Kitchen" });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(player.unlock).toHaveBeenCalledTimes(1);
    await screen.findByText("Connecting…");
    expect(screen.queryByText(/Played/)).toBeNull();
    await act(async () => {
      await handlers["play-sound"]({ id: "1", type: "play-sound", sound: "bark", url: "/sounds/bark.mp3" });
    });
    expect(player.play).toHaveBeenCalledWith({ id: "bark", url: "/sounds/bark.mp3" });
    expect(screen.getByText(/^Played bark · \d{1,2}:\d{2}/)).toBeInTheDocument();
  });
});
