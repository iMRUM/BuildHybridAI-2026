import { HeaderSlot, HeaderSlotProvider } from "../shell/HeaderSlot";
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Timestamp } from "firebase/firestore";
import { fakeRouter } from "./fakeRouter";
import { fakePlayer, fakeSoundsRepo, resolveBuiltin } from "./soundFakes.test-util";
import type { LiveSource, LiveSourceStatus } from "../../sources/types";
import type { EventDoc, Rule } from "../../rules/model";
import { MemoryRouter } from "react-router";
import { DEFAULT_CAP_LIMITS, setCapLimits } from "../../inference/router/cap";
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
      addStream: vi.fn(),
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
    expect(screen.queryByText("Router not connected yet — counts appear when the hybrid loop is running.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Where it was decided" }));
    expect(screen.getByText("Router not connected yet — counts appear when the hybrid loop is running.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(2));
    expect(within(screen.getByRole("region", { name: "Events" })).getByText("On this laptop")).toBeInTheDocument();
    expect(container.querySelector('[aria-label="Kitchen cam, Kitchen"]')).toHaveClass("alert-critical");
    expect(container.querySelector('[aria-label="Garage cam, Kitchen"]')).not.toHaveClass("alert-critical");

    expect(screen.queryByRole("heading", { name: "What are you adding?" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "+ Add a camera" }));
    expect(screen.getByRole("heading", { name: "What are you adding?" })).toBeInTheDocument();
    router.stop();
  });

  it("a tile's Show boxes switch reaches the router and is remembered (P72)", async () => {
    localStorage.clear();
    const live = src("s1", "Kitchen cam", "idle");
    const manager = { load: vi.fn(async () => [live]), list: () => [live] } as unknown as HubSourceManager;
    const base = disconnectedRouter({ probe: async () => ({ state: "available" }) });
    const setBoxes = vi.fn();
    const router: HubRouter = Object.assign(Object.create(base) as HubRouter, { setBoxes });
    const start = vi.fn(async () => ({ on: () => () => {}, stop: vi.fn(), stats: () => ({ candidates: 0, audioEvents: 0, throttled: false }) }));
    const none = vi.fn((_db: unknown, _hid: string, cb: (x: never[]) => void) => (cb([]), () => {}));
    render(<HubScreen deps={{ manager, router, hid: "h1", start: start as never, watchEvents: none as never, watchRules: none as never }} />);

    fireEvent.click(await screen.findByRole("button", { name: "Camera options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Show boxes" }));
    await waitFor(() => expect(setBoxes).toHaveBeenLastCalledWith("s1", true));
    expect(localStorage.getItem("hearthguard.boxes.s1")).toBe("1");
    expect(screen.getByText(/Boxes come from cloud checks, none yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Camera options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Hide boxes" }));
    await waitFor(() => expect(setBoxes).toHaveBeenLastCalledWith("s1", false));
    base.stop();
    localStorage.clear();
  });

  it("warns on the hub when the last alert reached no phone (P61)", async () => {
    const manager: HubSourceManager = {
      load: vi.fn(async () => []),
      list: () => [],
      addLocal: vi.fn(),
      addFile: vi.fn(),
      addWebRtc: vi.fn(),
      addRtsp: vi.fn(),
      addStream: vi.fn(),
      provideFile: vi.fn(),
      remove: vi.fn(),
    };
    const router = disconnectedRouter({ probe: async () => ({ state: "available" }) });
    const start = vi.fn(async () => ({ on: () => () => {}, stop: vi.fn(), stats: () => ({ candidates: 0, audioEvents: 0, throttled: false }) }));
    const watchEvents = vi.fn((_db: unknown, _hid: string, cb: (e: EventDoc[]) => void) => {
      cb([event({ notifyResult: "no-devices" })]);
      return () => {};
    });
    const watchRules = vi.fn((_db: unknown, _hid: string, cb: (r: Rule[]) => void) => {
      cb([rule()]);
      return () => {};
    });
    render(
      <HubScreen deps={{ manager, router, hid: "h1", start: start as never, watchEvents: watchEvents as never, watchRules: watchRules as never }} />,
    );
    expect(await screen.findByText(/No phone got the last alert: Unattended fire — Kitchen/)).toBeInTheDocument();
    router.stop();
  });

  it("opens the rules drawer from the hub while the tiles stay rendered", async () => {
    const cam = src("s1", "Kitchen cam", "idle");
    const manager: HubSourceManager = {
      load: vi.fn(async () => [cam]),
      list: () => [cam],
      addLocal: vi.fn(),
      addFile: vi.fn(),
      addWebRtc: vi.fn(),
      addRtsp: vi.fn(),
      addStream: vi.fn(),
      provideFile: vi.fn(),
      remove: vi.fn(),
    };
    const router = disconnectedRouter({ probe: async () => ({ state: "available" }) });
    const start = vi.fn(async () => ({ on: () => () => {}, stop: vi.fn(), stats: () => ({ candidates: 0, audioEvents: 0, throttled: false }) }));
    const none = vi.fn((_db: unknown, _hid: string, cb: (x: never[]) => void) => {
      cb([]);
      return () => {};
    });
    const watchRules = vi.fn((_db: unknown, _hid: string, cb: (r: Rule[]) => void) => {
      cb([rule({ id: "unattended-fire", name: "Unattended fire" })]);
      return () => {};
    });
    render(
      <HubScreen
        deps={{ manager, router, hid: "h1", start: start as never, watchEvents: none as never, watchRules: watchRules as never, soundsRepo: fakeSoundsRepo() }}
      />,
    );
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Rules" }));
    expect(screen.getByRole("dialog", { name: "Rules" })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Unattended fire" })).toBeInTheDocument();
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(watchRules).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Close rules" }));
    expect(screen.queryByRole("dialog", { name: "Rules" })).toBeNull();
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
      addStream: vi.fn(),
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

  it("shows the away digest when given a text assistant, and counts its answer in the strip", async () => {
    const manager: HubSourceManager = {
      load: vi.fn(async () => []),
      list: () => [],
      addLocal: vi.fn(),
      addFile: vi.fn(),
      addWebRtc: vi.fn(),
      addRtsp: vi.fn(),
      addStream: vi.fn(),
      provideFile: vi.fn(),
      remove: vi.fn(),
    };
    const router = disconnectedRouter({ probe: async () => ({ state: "available" }) });
    const none = vi.fn((_db: unknown, _hid: string, cb: (x: never[]) => void) => {
      cb([]);
      return () => {};
    });
    const { createTextTally } = await import("../../inference/text");
    const tally = createTextTally();
    const assistant = {
      ask: vi.fn(async () => {
        tally.record("device");
        // P56: the model returns a pick; the card writes the sentence.
        return { text: '{"answer":"events","lines":[1]}', source: "device" as const, latencyMs: 800 };
      }),
    };
    const list = vi.fn(async () => [event({ createdAt: Timestamp.fromMillis(Date.now() - 60_000) })]);
    render(
      <HubScreen
        deps={{
          manager,
          router,
          hid: "h1",
          watchEvents: none as never,
          watchRules: none as never,
          // Fresh storage: earlier tests' hubs stored a last-seen of "now" for h1.
          digest: { assistant, list, tally, storage: { getItem: () => null, setItem: () => {} } as unknown as Storage },
        }}
      />,
    );
    const card = await screen.findByRole("region", { name: "While you were out" });
    expect(await within(card).findByText(/^1 event while you were out/)).toBeInTheDocument();
    expect(within(card).getByText("Written on this laptop")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Where it was decided" }));
    expect(await screen.findByTestId("text-tally")).toHaveTextContent("1 answer on-device · 0 in cloud");
    router.stop();
  });

  it("a guest household cannot pair a phone", async () => {
    const manager: HubSourceManager = {
      load: vi.fn(async () => []),
      list: () => [],
      addLocal: vi.fn(),
      addFile: vi.fn(),
      addWebRtc: vi.fn(),
      addRtsp: vi.fn(),
      addStream: vi.fn(),
      provideFile: vi.fn(),
      remove: vi.fn(),
    };
    const router = disconnectedRouter({ probe: async () => ({ state: "available" }) });
    const none = vi.fn((_db: unknown, _hid: string, cb: (x: never[]) => void) => {
      cb([]);
      return () => {};
    });
    render(<HubScreen deps={{ manager, router, hid: "h1", canPairPhone: false, watchEvents: none as never, watchRules: none as never }} />);
    fireEvent.click(await screen.findByRole("button", { name: "+ Add a camera" }));
    expect(screen.getByRole("button", { name: /^A phone/ })).toBeDisabled();
    expect(screen.getByText("Sign in with Google to pair a phone")).toBeInTheDocument();
    router.stop();
  });

  it("shows the cloud-paused banner when the owner switches cloud AI off (P58)", async () => {
    const manager: HubSourceManager = {
      load: vi.fn(async () => []),
      list: () => [],
      addLocal: vi.fn(),
      addFile: vi.fn(),
      addWebRtc: vi.fn(),
      addRtsp: vi.fn(),
      addStream: vi.fn(),
      provideFile: vi.fn(),
      remove: vi.fn(),
    };
    const none = vi.fn((_db: unknown, _hid: string, cb: (x: never[]) => void) => {
      cb([]);
      return () => {};
    });
    const deps = { manager, router: disconnectedRouter({ probe: async () => ({ state: "available" as const }) }), hid: "h1", watchEvents: none as never, watchRules: none as never };
    setCapLimits({ ...DEFAULT_CAP_LIMITS, enabled: false });
    try {
      render(<HubScreen deps={deps} />);
      await screen.findByText("Gemini Nano ready");
      expect(screen.getByText("Cloud AI is paused by the owner. On-device checks keep running.")).toBeInTheDocument();
    } finally {
      setCapLimits(DEFAULT_CAP_LIMITS);
    }
  });

  it("warns when the hub page is not a secure context", async () => {
    const manager: HubSourceManager = {
      load: vi.fn(async () => []),
      list: () => [],
      addLocal: vi.fn(),
      addFile: vi.fn(),
      addWebRtc: vi.fn(),
      addRtsp: vi.fn(),
      addStream: vi.fn(),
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

/** No TTS in tests: a critical event's read-aloud fails at once, so its siren starts at once (P35). */
const noSpeech = { get: async () => Promise.reject(new Error("no speech in tests")) };

describe("HubScreen sound actions (P12)", () => {
  const manager = (): HubSourceManager => ({
    load: vi.fn(async () => []),
    list: () => [],
    addLocal: vi.fn(),
    addFile: vi.fn(),
    addWebRtc: vi.fn(),
    addRtsp: vi.fn(),
    addStream: vi.fn(),
    provideFile: vi.fn(),
    remove: vi.fn(),
  });
  const none = vi.fn((_db: unknown, _hid: string, cb: (x: never[]) => void) => {
    cb([]);
    return () => {};
  });

  it("an acknowledged event stops the siren it raised", async () => {
    const router = fakeRouter();
    const { player } = fakePlayer(true);
    let push: (e: EventDoc[]) => void = () => {};
    const watchEvents = vi.fn((_db: unknown, _hid: string, cb: (e: EventDoc[]) => void) => {
      push = cb;
      cb([]);
      return () => {};
    });
    render(
      <HubScreen
        deps={{ manager: manager(), router, hid: "h1", player, resolveSound: resolveBuiltin, speech: noSpeech, soundsRepo: fakeSoundsRepo(), watchEvents: watchEvents as never, watchRules: none as never }}
      />,
    );
    const src = { id: "s1", name: "Kitchen cam", room: "Kitchen", kind: "file" as const, modalities: ["video" as const] };
    await waitFor(() => expect(screen.getByText("Sound on", { exact: false })).toBeInTheDocument());
    act(() => router.emitConfirmed({ eventId: "e1", rule: rule({ actions: [{ type: "siren" }] }), source: src, at: 1 }));
    expect(await screen.findByRole("button", { name: "Stop siren" })).toBeInTheDocument();
    act(() => push([event({ id: "e1", ack: { by: "u", at: Timestamp.fromMillis(2), kind: "seen" } })]));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Stop siren" })).toBeNull());
    router.stop();
  });

  it("shows the Test actions panel only with ?debug=actions", async () => {
    const common = { manager: manager(), hid: "h1", player: fakePlayer(true).player, resolveSound: resolveBuiltin, soundsRepo: fakeSoundsRepo(), watchEvents: none as never, watchRules: none as never };
    const r1 = fakeRouter();
    const first = render(<HubScreen deps={{ ...common, router: r1, search: "" }} />);
    await screen.findByRole("button", { name: "Rules" });
    expect(screen.queryByText("Test actions")).toBeNull();
    first.unmount();
    r1.stop();
    const r2 = fakeRouter();
    render(<HubScreen deps={{ ...common, router: r2, search: "?debug=actions" }} />);
    expect(await screen.findByText("Test actions")).toBeInTheDocument();
    r2.stop();
  });

  it("has no Sounds button or panel: sounds live in the rule editor (P78)", async () => {
    const router = fakeRouter();
    render(
      <HubScreen
        deps={{ manager: manager(), router, hid: "h1", player: fakePlayer(true).player, resolveSound: resolveBuiltin, soundsRepo: fakeSoundsRepo(), watchEvents: none as never, watchRules: none as never }}
      />,
    );
    await screen.findByRole("button", { name: "Rules" });
    expect(screen.queryByRole("button", { name: "Sounds" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Sounds" })).toBeNull();
    router.stop();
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

type Snap = ReturnType<typeof emptySnapshot>;

/** A router whose snapshot the test sets by hand. */
function scriptedRouter(initial: Snap) {
  let snap = initial;
  const ls = new Set<() => void>();
  const r: HubRouter & { set(s: Snap): void } = {
    snapshot: () => snap,
    subscribe: (cb) => {
      ls.add(cb);
      return () => ls.delete(cb);
    },
    attach: vi.fn(),
    detach: vi.fn(),
    stop: vi.fn(),
    set(s) {
      snap = s;
      ls.forEach((cb) => cb());
    },
  };
  return r;
}

function twoCams(): HubSourceManager {
  const a = src("s1", "Kitchen cam", "idle");
  const b = src("s2", "Hall cam", "idle");
  return {
    load: vi.fn(async () => [a, b]),
    list: () => [a, b],
    addLocal: vi.fn(),
    addFile: vi.fn(),
    addWebRtc: vi.fn(),
    addRtsp: vi.fn(),
    addStream: vi.fn(),
    provideFile: vi.fn(),
    remove: vi.fn(),
  };
}

const running = (checks: number, recent: Snap["recent"] = []): Snap => ({
  ...emptySnapshot({ state: "available" }),
  connected: true,
  state: "running",
  device: { ...emptySnapshot({ state: "available" }).device, checks },
  recent,
});

describe("HubScreen (P41 night watch)", () => {
  const none = vi.fn((_db: unknown, _hid: string, cb: (x: never[]) => void) => {
    cb([]);
    return () => {};
  });
  const start = vi.fn(async () => ({ on: () => () => {}, stop: vi.fn(), stats: () => ({ candidates: 0, audioEvents: 0, throttled: false }) }));
  const deps = (router: HubRouter) => ({
    manager: twoCams(),
    router,
    hid: "h1",
    start: start as never,
    watchEvents: none as never,
    watchRules: none as never,
    soundsRepo: fakeSoundsRepo(),
  });

  it("hub controls live in the one header: model status, Sound menu, Rules, + Add a camera (P78)", async () => {
    const { container } = render(
      <HeaderSlotProvider>
        <header>
          <HeaderSlot />
        </header>
        <HubScreen deps={deps(scriptedRouter(running(0)))} />
      </HeaderSlotProvider>,
    );
    const header = screen.getByRole("banner");
    await waitFor(() => expect(within(header).getByText("Gemini Nano ready")).toBeInTheDocument());
    expect(within(header).getByRole("button", { name: "Sound" })).toBeInTheDocument();
    for (const name of ["Rules", "+ Add a camera"]) expect(within(header).getByRole("button", { name })).toBeInTheDocument();
    expect(within(header).queryByRole("button", { name: "Sounds" })).toBeNull();
    expect(container.querySelector(".hub-bar")).toBeNull();
  });

  it("the Sound menu holds sound on/off and read critical alerts aloud (P78)", async () => {
    render(<HubScreen deps={deps(scriptedRouter(running(0)))} />);
    fireEvent.click(await screen.findByRole("button", { name: "Sound" }));
    const menu = screen.getByRole("menu", { name: "Sound" });
    expect(within(menu).getByRole("menuitemcheckbox", { name: "Read critical alerts aloud" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sound" })).toHaveTextContent(/Sound (on|off)/);
    expect(within(menu).getByText(/alarms and (rule )?sounds/i)).toBeInTheDocument();
  });

  it("keeps monitoring while the rules drawer is open", async () => {
    const router = scriptedRouter(running(1));
    render(<HubScreen deps={deps(router)} />);
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(2));
    fireEvent.click(screen.getByRole("button", { name: "Where it was decided" }));
    expect(screen.getByText(/^1 on-device check ·/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Rules" }));
    act(() => router.set(running(2)));
    expect(screen.getByRole("dialog", { name: "Rules" })).toBeInTheDocument();
    expect(screen.getByText(/^2 on-device checks ·/)).toBeInTheDocument();
    expect(screen.getAllByRole("article")).toHaveLength(2);
  });

  it("awake goes to the tile of the newest device decision", async () => {
    const d: Snap["recent"][number] = {
      at: Date.now(),
      where: "device",
      kind: "frame-check",
      sourceId: "s2",
      sourceName: "Hall cam",
      room: "Kitchen",
      ruleIds: [],
      outcome: "no-match",
      latencyMs: 100,
      framesSent: 0,
    };
    const { container } = render(<HubScreen deps={deps(scriptedRouter(running(1, [d])))} />);
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(2));
    expect(container.querySelector('[aria-label="Hall cam, Kitchen"]')).toHaveClass("awake");
    expect(container.querySelector('[aria-label="Kitchen cam, Kitchen"]')).not.toHaveClass("awake");
  });
});
