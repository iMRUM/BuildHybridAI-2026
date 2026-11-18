import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { User } from "firebase/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../../auth/AuthProvider";
import type { NodeSession, NodeState } from "../../sources/webrtc";
import { loadPairing, savePairing } from "../../sources/webrtc/pairing";
import { NodeScreen } from "./NodeScreen";

vi.mock("../../firebase/app", () => ({ db: {} }));

const auth = { user: { uid: "u1" } as User, loading: false };

function fakeSession() {
  let st: NodeState = "idle";
  let ping: number | null = null;
  const stateCbs = new Set<(s: NodeState, e?: string) => void>();
  const pingCbs = new Set<() => void>();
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
    onStream: () => () => {},
  };
  return {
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

beforeEach(() => localStorage.clear());

describe("NodeScreen", () => {
  it("asks to scan the QR code when there is no pairing", () => {
    setup("/node", { session: () => fakeSession().session, readSource: source });
    expect(screen.getByRole("heading", { name: "Camera node" })).toBeInTheDocument();
    expect(screen.getByText("Scan the QR code on the hub")).toBeInTheDocument();
  });

  it("saves pairing params from the URL", async () => {
    setup("/node?hid=h1&source=s1", { session: () => fakeSession().session, readSource: source });
    await screen.findByText("Kitchen cam · Kitchen");
    expect(loadPairing()).toEqual({ hid: "h1", sourceId: "s1" });
  });

  it("falls back to the stored pairing", async () => {
    savePairing({ hid: "h2", sourceId: "s2" });
    const readSource = vi.fn(source);
    setup("/node", { session: () => fakeSession().session, readSource });
    await screen.findByText("Kitchen cam · Kitchen");
    expect(readSource).toHaveBeenCalledWith({ hid: "h2", sourceId: "s2" });
  });

  it("explains a different account", async () => {
    setup("/node?hid=h1&source=s1", { session: () => fakeSession().session, readSource: async () => "denied" });
    expect(await screen.findByText("This phone is signed in to a different account than the hub.")).toBeInTheDocument();
  });

  it("offers to forget a removed camera", async () => {
    setup("/node?hid=h1&source=s1", { session: () => fakeSession().session, readSource: async () => "missing" });
    expect(await screen.findByText("This camera was removed on the hub.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Forget" }));
    expect(loadPairing()).toBeNull();
    expect(screen.getByText("Scan the QR code on the hub")).toBeInTheDocument();
  });

  it("shows a retry when the camera cannot be loaded", async () => {
    const readSource = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ name: "Kitchen cam", room: "Kitchen" });
    setup("/node?hid=h1&source=s1", { session: () => fakeSession().session, readSource });
    expect(await screen.findByText("Couldn't load this camera: offline")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("Kitchen cam · Kitchen");
  });

  it("starts the rear camera by default and the front when chosen", async () => {
    const f = fakeSession();
    setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByText("Kitchen cam · Kitchen");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(f.s.start).toHaveBeenCalledWith("rear"));
    fireEvent.click(await screen.findByRole("button", { name: "Stop" }));
    await waitFor(() => expect(f.s.stop).toHaveBeenCalled());
    fireEvent.click(await screen.findByLabelText("Front"));
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(f.s.start).toHaveBeenLastCalledWith("front"));
  });

  it("shows status, wake lock and last ping while running", async () => {
    const f = fakeSession();
    setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByText("Kitchen cam · Kitchen");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await screen.findByText("Connecting…");
    act(() => f.emit("live"));
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(screen.getByText(/Screen may turn off/)).toBeInTheDocument(); // jsdom has no wakeLock
    act(() => f.ping(Date.now()));
    expect(screen.getByText(/Last ping \d+ s ago/)).toBeInTheDocument();
    act(() => f.emit("hub-not-answering"));
    expect(screen.getByText("Hub not answering")).toBeInTheDocument();
    act(() => f.emit("reconnecting"));
    expect(screen.getByText("Reconnecting…")).toBeInTheDocument();
  });

  it("says another phone took over and allows starting again", async () => {
    const f = fakeSession();
    setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByText("Kitchen cam · Kitchen");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await screen.findByText("Connecting…");
    act(() => f.emit("taken-over"));
    expect(screen.getByText("Another phone took over this camera")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
  });

  it("shows an error and allows starting again", async () => {
    const f = fakeSession();
    setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByText("Kitchen cam · Kitchen");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await screen.findByText("Connecting…");
    act(() => f.emit("error", "Permission denied"));
    expect(screen.getByText("Something went wrong: Permission denied")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
  });

  it("stops the session on unmount", async () => {
    const f = fakeSession();
    const { unmount } = setup("/node?hid=h1&source=s1", { session: () => f.session, readSource: source });
    await screen.findByText("Kitchen cam · Kitchen");
    unmount();
    expect(f.s.stop).toHaveBeenCalled();
  });
});
