import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { LiveSource, LiveSourceStatus } from "../../sources/types";
import type { EventDoc, Rule } from "../../rules/model";
import { MemoryRouter } from "react-router";
import { HubScreen } from "./HubScreen";
import { disconnectedRouter } from "./disconnectedRouter";
import { emptySnapshot, type HubRouter } from "./routerPort";
import type { HubSourceManager } from "./useHubSources";
import { event, rule } from "./fixtures.test-util";

const mocks = vi.hoisted(() => ({ household: { status: "loading" } as unknown, pickRouter: vi.fn() }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "s" } }) }));
vi.mock("../../household/useHousehold", () => ({ useHousehold: () => mocks.household }));
vi.mock("./useHubRouter", async (orig) => ({ ...(await orig<object>()), pickRouter: mocks.pickRouter }));

function src(id: string, name: string, status: LiveSourceStatus): LiveSource {
  let st = status;
  const ls = new Set<(s: LiveSourceStatus) => void>();
  return {
    id,
    name,
    room: "Kitchen",
    kind: "local",
    modalities: ["video"],
    status: () => st,
    start: vi.fn(async () => {
      st = "live";
      ls.forEach((cb) => cb("live"));
      return {} as MediaStream;
    }),
    stop: vi.fn(),
    onStatus: (cb) => {
      ls.add(cb);
      return () => ls.delete(cb);
    },
  };
}

describe("HubScreen", () => {
  it("composes strip, tiles and timeline from injected deps", async () => {
    const live = src("s1", "Kitchen cam", "idle");
    const away = src("s2", "Garage cam", "needs-input");
    const manager: HubSourceManager = {
      load: vi.fn(async () => [live, away]),
      list: () => [live, away],
      addLocal: vi.fn(),
      addFile: vi.fn(),
      addWebRtc: vi.fn(),
      addRtsp: vi.fn(),
      provideFile: vi.fn(),
      remove: vi.fn(),
    };
    const router = disconnectedRouter({ probe: async () => ({ state: "available" }) });
    const start = vi.fn(async () => ({ on: () => () => {}, stop: vi.fn(), stats: () => ({ candidates: 0, audioEvents: 0, throttled: false }) }));
    const watchEvents = vi.fn((_db: unknown, _hid: string, cb: (e: EventDoc[]) => void) => {
      cb([event({ createdAt: null })]);
      return () => {};
    });
    const watchRules = vi.fn((_db: unknown, _hid: string, cb: (r: Rule[]) => void) => {
      cb([rule()]);
      return () => {};
    });

    const { container } = render(
      <HubScreen deps={{ manager, router, hid: "h1", start: start as never, watchEvents: watchEvents as never, watchRules: watchRules as never }} />,
    );

    expect(await screen.findByText("Gemini Nano ready")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Hub" })).toBeInTheDocument();
    expect(screen.getByText("Router not connected yet — counts appear when the hybrid loop is running.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(2));
    expect(within(screen.getByRole("region", { name: "Events" })).getByText("on-device")).toBeInTheDocument();
    expect(container.querySelector('[aria-label="Kitchen cam, Kitchen"]')).toHaveClass("alert-critical");
    expect(container.querySelector('[aria-label="Garage cam, Kitchen"]')).not.toHaveClass("alert-critical");

    expect(screen.queryByRole("button", { name: "Scan devices" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "+ Add" }));
    expect(screen.getByRole("button", { name: "Scan devices" })).toBeInTheDocument();
    router.stop();
  });

  it("shows why the router could not start, and passes household settings to it", async () => {
    const manager: HubSourceManager = {
      load: vi.fn(async () => []),
      list: () => [],
      addLocal: vi.fn(),
      addFile: vi.fn(),
      addWebRtc: vi.fn(),
      addRtsp: vi.fn(),
      provideFile: vi.fn(),
      remove: vi.fn(),
    };
    const snap = { ...emptySnapshot({ state: "unavailable" }), state: "off" as const, error: "rc down" };
    const setSettings = vi.fn();
    const router: HubRouter = { snapshot: () => snap, subscribe: () => () => {}, attach() {}, detach() {}, stop() {}, setSettings };
    const none = vi.fn((_db: unknown, _hid: string, cb: (x: never[]) => void) => {
      cb([]);
      return () => {};
    });
    const settings = { unattendedWindowSec: 120, escalateAfterSec: 60 };
    render(<HubScreen deps={{ manager, router, hid: "h1", settings, watchEvents: none as never, watchRules: none as never }} />);
    expect(await screen.findByText("Couldn't start the hub: rc down")).toBeInTheDocument();
    expect(setSettings).toHaveBeenCalledWith(settings);
  });

  it("a guest household cannot pair a phone", async () => {
    const manager: HubSourceManager = {
      load: vi.fn(async () => []),
      list: () => [],
      addLocal: vi.fn(),
      addFile: vi.fn(),
      addWebRtc: vi.fn(),
      addRtsp: vi.fn(),
      provideFile: vi.fn(),
      remove: vi.fn(),
    };
    const router = disconnectedRouter({ probe: async () => ({ state: "available" }) });
    const none = vi.fn((_db: unknown, _hid: string, cb: (x: never[]) => void) => {
      cb([]);
      return () => {};
    });
    render(<HubScreen deps={{ manager, router, hid: "h1", canPairPhone: false, watchEvents: none as never, watchRules: none as never }} />);
    fireEvent.click(await screen.findByRole("button", { name: "+ Add" }));
    expect(screen.getByRole("radio", { name: "Phone camera" })).toBeDisabled();
    expect(screen.getByText("Sign in with Google to pair a phone")).toBeInTheDocument();
    router.stop();
  });

  it("warns when the hub page is not a secure context", async () => {
    const manager: HubSourceManager = {
      load: vi.fn(async () => []),
      list: () => [],
      addLocal: vi.fn(),
      addFile: vi.fn(),
      addWebRtc: vi.fn(),
      addRtsp: vi.fn(),
      provideFile: vi.fn(),
      remove: vi.fn(),
    };
    const none = vi.fn((_db: unknown, _hid: string, cb: (x: never[]) => void) => {
      cb([]);
      return () => {};
    });
    const text = "This hub page isn't a secure context (open it at http://localhost), so audio checks, ping and the hub lock won't work.";
    const deps = () => ({ manager, router: disconnectedRouter({ probe: async () => ({ state: "available" as const }) }), hid: "h1", watchEvents: none as never, watchRules: none as never });
    const secure = Object.getOwnPropertyDescriptor(window, "isSecureContext");
    try {
      Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
      const a = deps();
      const first = render(<HubScreen deps={a} />);
      await screen.findByText("Gemini Nano ready");
      expect(screen.queryByText(text)).toBeNull();
      first.unmount();
      a.router.stop();
      Object.defineProperty(window, "isSecureContext", { value: false, configurable: true });
      const b = deps();
      render(<HubScreen deps={b} />);
      expect(await screen.findByText(text)).toBeInTheDocument();
      b.router.stop();
    } finally {
      if (secure) Object.defineProperty(window, "isSecureContext", secure);
      else delete (window as { isSecureContext?: boolean }).isSecureContext;
    }
  });
});

describe("HubScreen for a member", () => {
  it("shows a note, not a router or source manager", () => {
    mocks.household = { status: "ready", household: { id: "o", myRole: "secondary" } };
    render(
      <MemoryRouter>
        <HubScreen />
      </MemoryRouter>,
    );
    expect(screen.getByText("You're a member of this household. The hub runs on the owner's account.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /alerts/i })).toHaveAttribute("href", "/alerts");
    expect(mocks.pickRouter).not.toHaveBeenCalled();
  });
});
