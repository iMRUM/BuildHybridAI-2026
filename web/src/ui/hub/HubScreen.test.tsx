import { HeaderSlot, HeaderSlotProvider, useHeaderSettings } from "../shell/HeaderSlot";
import { Menu } from "../shell/Menu";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Timestamp } from "firebase/firestore";
import { fakeRouter } from "./fakeRouter";
import { fakePlayer, fakeSoundsRepo, resolveBuiltin } from "./soundFakes.test-util";
import type { LiveSource, LiveSourceStatus } from "../../sources/types";
import type { EventDoc, Rule } from "../../rules/model";
import { MemoryRouter } from "react-router";
import { DEFAULT_CAP_LIMITS, guestCaps, setCapLimits, setGuestCaps } from "../../inference/router/cap";
import { HubScreen } from "./HubScreen";
import { disconnectedRouter } from "./disconnectedRouter";
import { emptySnapshot, type HubRouter } from "./routerPort";
import type { HubSourceManager } from "./useHubSources";
import { event, rule } from "./fixtures.test-util";

const mocks = vi.hoisted(() => ({ household: { status: "loading" } as unknown, pickRouter: vi.fn(), noRouter: false, ice: vi.fn(async () => [] as RTCIceServer[]) }));
vi.mock("../../sources/webrtc/cloudIceServers", () => ({ cloudIceServers: mocks.ice }));
vi.mock("../../auth/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "s" } }) }));
vi.mock("../../household/useHousehold", () => ({ useHousehold: () => mocks.household }));
vi.mock("./useHubRouter", async (orig) => {
  const real = await orig<typeof import("./useHubRouter")>();
  // P81: with noRouter the owner hub stops at "Starting the hub…", after its source manager is built.
  return { ...real, pickRouter: mocks.pickRouter, useOwnedRouter: (f: never, k: string | undefined) => (mocks.noRouter ? null : real.useOwnedRouter(f, k)) };
});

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
    // The status strip is always on screen (critique 2026-11-28): the alarm first, the path of light beside it.
    const strip = screen.getByRole("region", { name: "Home status" });
    expect(within(strip).getByText("Unattended fire in the Kitchen.")).toBeInTheDocument();
    expect(within(strip).getByText("Counts appear once the hub is running.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Where it was decided" })).toBeNull();
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(2));
    expect(within(container.querySelector('[aria-label="Kitchen cam, Kitchen"]') as HTMLElement).getByRole("button", { name: "Seen it" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Events" })).getByText("On this laptop")).toBeInTheDocument();
    expect(container.querySelector('[aria-label="Kitchen cam, Kitchen"]')).toHaveClass("alert-critical");
    expect(container.querySelector('[aria-label="Garage cam, Kitchen"]')).not.toHaveClass("alert-critical");

    expect(screen.queryByRole("heading", { name: "What are you adding?" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add a camera" }));
    expect(screen.getByRole("heading", { name: "What are you adding?" })).toBeInTheDocument();
    router.stop();
  });

  it("P91: an alarming camera moves to the front, and every card carries the status badge", async () => {
    const a = src("s1", "Kitchen cam", "idle");
    const b = src("s2", "Garage cam", "idle");
    const manager = { load: vi.fn(async () => [a, b]), list: () => [a, b] } as unknown as HubSourceManager;
    const router = disconnectedRouter({ probe: async () => ({ state: "available" }) });
    const start = vi.fn(async () => ({ on: () => () => {}, stop: vi.fn(), stats: () => ({ candidates: 0, audioEvents: 0, throttled: false }) }));
    const watchEvents = vi.fn((_db: unknown, _hid: string, cb: (e: EventDoc[]) => void) => (cb([event({ sourceId: "s2", sourceName: "Garage cam" })]), () => {}));
    const watchRules = vi.fn((_db: unknown, _hid: string, cb: (r: Rule[]) => void) => (cb([rule()]), () => {}));
    render(<HubScreen deps={{ manager, router, hid: "h1", start: start as never, watchEvents: watchEvents as never, watchRules: watchRules as never }} />);
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(2));
    const [first, second] = screen.getAllByRole("article");
    expect(first).toHaveAccessibleName("Garage cam, Kitchen");
    expect(first.querySelector(".card-status")).toHaveTextContent("Unattended fire");
    expect(second.querySelector(".card-status")).not.toBeNull();
    router.stop();
  });

  it("an alarm is answered on its tile, with the fire it took over, and one fire is one alarm (critique 2026-11-28)", async () => {
    const live = src("s1", "Kitchen cam", "idle");
    const manager = { load: vi.fn(async () => [live]), list: () => [live] } as unknown as HubSourceManager;
    const router = disconnectedRouter({ probe: async () => ({ state: "available" }) });
    const start = vi.fn(async () => ({ on: () => () => {}, stop: vi.fn(), stats: () => ({ candidates: 0, audioEvents: 0, throttled: false }) }));
    const attended = event({ id: "a", ruleId: "fire-attended", ruleName: "Fire or smoke (people present)", severity: "warning", createdAt: Timestamp.fromMillis(Date.now() - 150_000) });
    const unattended = event({ id: "u", ruleId: "unattended-fire", createdAt: Timestamp.fromMillis(Date.now() - 20_000) });
    const watchEvents = vi.fn((_db: unknown, _hid: string, cb: (e: EventDoc[]) => void) => (cb([unattended, attended]), () => {}));
    const none = vi.fn((_db: unknown, _hid: string, cb: (x: never[]) => void) => (cb([]), () => {}));
    const ack = vi.fn(async () => {});
    render(<HubScreen deps={{ manager, router, hid: "h1", start: start as never, watchEvents: watchEvents as never, watchRules: none as never, ack }} />);
    const tile = await screen.findByRole("article", { name: "Kitchen cam, Kitchen" });
    expect(screen.queryByText("Fire or smoke (people present)")).toBeNull();
    fireEvent.click(within(tile).getByRole("button", { name: "Seen it" }));
    await waitFor(() => expect(ack).toHaveBeenCalledTimes(2));
    expect(ack).toHaveBeenCalledWith("u", "seen");
    expect(ack).toHaveBeenCalledWith("a", "seen");
    router.stop();
  });

  describe("P100: keyboard path to answer an alarm", () => {
    const setup = (
      withDigest = false,
      status: EventDoc["status"] = "confirmed",
      ack: (id: string, k: string) => Promise<void> = vi.fn(async () => {}),
    ) => {
      const live = src("s1", "Kitchen cam", "idle");
      const manager = { load: vi.fn(async () => [live]), list: () => [live] } as unknown as HubSourceManager;
      const router = disconnectedRouter({ probe: async () => ({ state: "available" }) });
      const start = vi.fn(async () => ({ on: () => () => {}, stop: vi.fn(), stats: () => ({ candidates: 0, audioEvents: 0, throttled: false }) }));
      const unattended = event({ id: "u", ruleId: "unattended-fire", createdAt: Timestamp.fromMillis(Date.now() - 20_000), status });
      const watchEvents = vi.fn((_db: unknown, _hid: string, cb: (e: EventDoc[]) => void) => (cb([unattended]), () => {}));
      const none = vi.fn((_db: unknown, _hid: string, cb: (x: never[]) => void) => (cb([]), () => {}));
      const digest = withDigest
        ? {
            assistant: { ask: vi.fn(async () => ({ text: '{"answer":"none"}', source: "device" as const, latencyMs: 1 })) },
            list: vi.fn(async () => []),
            storage: { getItem: () => null, setItem: () => {} } as unknown as Storage,
          }
        : undefined;
      render(
        <HubScreen
          deps={{ manager, router, hid: "h1", start: start as never, watchEvents: watchEvents as never, watchRules: none as never, ack: ack as never, digest: digest as never }}
        />,
      );
      return { router, ack };
    };

    it("A then Enter answers the alarm from the keyboard", async () => {
      const { router, ack } = setup();
      const tile = await screen.findByRole("article", { name: "Kitchen cam, Kitchen" });
      const seen = within(tile).getByRole("button", { name: "Seen it" });
      expect(seen).toHaveAttribute("aria-keyshortcuts", "A");
      fireEvent.keyDown(document.body, { key: "a" });
      expect(document.activeElement).toBe(seen);
      fireEvent.click(document.activeElement!);
      await waitFor(() => expect(ack).toHaveBeenCalledWith("u", "seen"));
      router.stop();
    });

    it("P110: a pending alarm shows no answer buttons until the cloud confirms", async () => {
      const { router } = setup(false, "pending");
      const tile = await screen.findByRole("article", { name: "Kitchen cam, Kitchen" });
      expect(within(tile).queryByRole("button", { name: "Seen it" })).toBeNull();
      expect(within(tile).queryByRole("alert")).toBeNull();
      router.stop();
    });

    it("the band shows the hint, hidden from screen readers", async () => {
      const { router } = setup();
      const tile = await screen.findByRole("article", { name: "Kitchen cam, Kitchen" });
      const band = within(tile).getByRole("alert");
      const hint = within(band).getByText("Press A to answer");
      expect(hint).toHaveAttribute("aria-hidden", "true");
      router.stop();
    });

    it("P107: the hint hides while the answer saves", async () => {
      const { router } = setup(false, "confirmed", vi.fn(() => new Promise<void>(() => {})));
      const tile = await screen.findByRole("article", { name: "Kitchen cam, Kitchen" });
      expect(within(tile).getByText("Press A to answer")).toBeInTheDocument();
      fireEvent.click(within(tile).getByRole("button", { name: "Seen it" }));
      await waitFor(() => expect(within(tile).queryByText("Press A to answer")).toBeNull());
      router.stop();
    });

    it("P107: A then Enter leaves focus on the answered card", async () => {
      const { router, ack } = setup();
      const tile = await screen.findByRole("article", { name: "Kitchen cam, Kitchen" });
      fireEvent.keyDown(document.body, { key: "a" });
      expect(document.activeElement).toBe(within(tile).getByRole("button", { name: "Seen it" }));
      fireEvent.click(document.activeElement!);
      expect(document.activeElement).toBe(tile);
      await waitFor(() => expect(ack).toHaveBeenCalledWith("u", "seen"));
      router.stop();
    });

    it("P107: False alarm from the keyboard leaves focus on the card too", async () => {
      const { router, ack } = setup();
      const tile = await screen.findByRole("article", { name: "Kitchen cam, Kitchen" });
      const falseAlarm = within(tile).getByRole("button", { name: "False alarm" });
      falseAlarm.focus();
      fireEvent.click(falseAlarm);
      expect(document.activeElement).toBe(tile);
      await waitFor(() => expect(ack).toHaveBeenCalledWith("u", "false_alarm"));
      router.stop();
    });

    it("P107: from the answered card, A reaches Seen it again after a failed save", async () => {
      const { router } = setup(false, "confirmed", vi.fn(async () => { throw new Error("offline"); }));
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const tile = await screen.findByRole("article", { name: "Kitchen cam, Kitchen" });
      const seen = within(tile).getByRole("button", { name: "Seen it" });
      fireEvent.keyDown(document.body, { key: "a" });
      fireEvent.click(document.activeElement!);
      await waitFor(() => expect(seen).not.toBeDisabled());
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "a" });
      expect(document.activeElement).toBe(seen);
      router.stop();
    });

    it("P107 review: focus stays on the answered card when the tiles re-sort after the save", async () => {
      const hall = src("s0", "Hall cam", "idle");
      const kitchen = src("s1", "Kitchen cam", "idle");
      const manager = { load: vi.fn(async () => [hall, kitchen]), list: () => [hall, kitchen] } as unknown as HubSourceManager;
      const router = disconnectedRouter({ probe: async () => ({ state: "available" }) });
      const start = vi.fn(async () => ({ on: () => () => {}, stop: vi.fn(), stats: () => ({ candidates: 0, audioEvents: 0, throttled: false }) }));
      const open = event({ id: "u", ruleId: "unattended-fire", createdAt: Timestamp.fromMillis(Date.now() - 20_000) });
      let push: (e: EventDoc[]) => void = () => {};
      const watchEvents = vi.fn((_db: unknown, _hid: string, cb: (e: EventDoc[]) => void) => ((push = cb), cb([open]), () => {}));
      const none = vi.fn((_db: unknown, _hid: string, cb: (x: never[]) => void) => (cb([]), () => {}));
      const ack = vi.fn(async () => {});
      render(<HubScreen deps={{ manager, router, hid: "h1", start: start as never, watchEvents: watchEvents as never, watchRules: none as never, ack }} />);
      const tile = await screen.findByRole("article", { name: "Kitchen cam, Kitchen" });
      await screen.findByRole("article", { name: "Hall cam, Kitchen" });
      // The alarming Kitchen card sorts first.
      expect(screen.getAllByRole("article")[0]).toBe(tile);
      fireEvent.keyDown(document.body, { key: "a" });
      fireEvent.click(document.activeElement!);
      expect(document.activeElement).toBe(tile);
      await waitFor(() => expect(ack).toHaveBeenCalledWith("u", "seen"));
      // Chromium drops focus to <body> when a node holding it is moved (React moves the Kitchen card
      // with appendChild); jsdom keeps it. Do as Chromium does for this test.
      const append = Node.prototype.appendChild;
      const insert = Node.prototype.insertBefore;
      const dropFocus = (n: Node) => {
        if (n.isConnected && n.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      };
      Node.prototype.appendChild = function <T extends Node>(this: Node, n: T): T {
        dropFocus(n);
        return append.call(this, n) as T;
      };
      Node.prototype.insertBefore = function <T extends Node>(this: Node, n: T, ref: Node | null): T {
        dropFocus(n);
        return insert.call(this, n, ref) as T;
      };
      try {
        // The answer lands: Kitchen stops alarming and goes back after Hall.
        act(() => push([{ ...open, ack: { by: "h1", at: Timestamp.fromMillis(Date.now()), kind: "seen" } }]));
        await waitFor(() => expect(screen.getAllByRole("article")[1]).toBe(tile));
        expect(document.activeElement).toBe(tile);
      } finally {
        Node.prototype.appendChild = append;
        Node.prototype.insertBefore = insert;
      }
      router.stop();
    });

    it('typing "a" in the Ask box stays in the Ask box', async () => {
      const { router } = setup(true);
      await screen.findByRole("article", { name: "Kitchen cam, Kitchen" });
      const ask = await screen.findByRole("textbox", { name: "Ask about your cameras" });
      ask.focus();
      expect(fireEvent.keyDown(ask, { key: "a" })).toBe(true);
      expect(document.activeElement).toBe(ask);
      router.stop();
    });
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
    fireEvent.click(screen.getByRole("menuitem", { name: "Outline what the cloud sees" }));
    await waitFor(() => expect(setBoxes).toHaveBeenLastCalledWith("s1", true));
    expect(localStorage.getItem("hearthguard.boxes.s1")).toBe("1");
    expect(screen.getByText(/Outlines come from cloud checks; none yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Camera options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Hide outlines" }));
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
    fireEvent.click(screen.getByRole("button", { name: "Edit rules" }));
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
    expect(await screen.findByText("The hub didn't start.")).toBeInTheDocument();
    expect(screen.getByText("Reload the page to try again.")).toBeInTheDocument();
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
    // No earlier visit in this storage: there was no "while you were out", only the last 24 hours.
    const card = await screen.findByRole("region", { name: "The last 24 hours" });
    expect(await within(card).findByText(/^1 event in the last 24 hours/)).toBeInTheDocument();
    expect(within(card).getByText("Written on this laptop")).toBeInTheDocument();
    expect(await screen.findByTestId("text-tally")).toHaveTextContent("1 answer on this laptop · 0 in the cloud");
    router.stop();
  });

  it("P87: a demo hub offers Change cameras; an owner's hub does not", async () => {
    for (const demo of [true, false]) {
      const live = src("demo-living", "Living room camera", "idle");
      const manager = { load: vi.fn(async () => [live]), list: () => [live] } as unknown as HubSourceManager;
      const router = disconnectedRouter({ probe: async () => ({ state: "available" }) });
      const start = vi.fn(async () => ({ on: () => () => {}, stop: vi.fn(), stats: () => ({ candidates: 0, audioEvents: 0, throttled: false }) }));
      const none = vi.fn((_db: unknown, _hid: string, cb: (x: never[]) => void) => (cb([]), () => {}));
      const { unmount } = render(
        <MemoryRouter>
          <HubScreen deps={{ manager, router, hid: "h1", start: start as never, watchEvents: none as never, watchRules: none as never, demo }} />
        </MemoryRouter>,
      );
      await screen.findByRole("article", { name: /Living room camera/ });
      const link = screen.queryByRole("link", { name: "Change cameras" });
      if (demo) expect(link).toHaveAttribute("href", "/demo/cameras");
      else expect(link).toBeNull();
      router.stop();
      unmount();
    }
  });

  it("P38: a demo hub shows What to watch; an owner's hub does not", async () => {
    for (const demo of [true, false]) {
      localStorage.clear();
      const live = src("demo-living", "Living room camera", "idle");
      const manager = { load: vi.fn(async () => [live]), list: () => [live] } as unknown as HubSourceManager;
      const router = disconnectedRouter({ probe: async () => ({ state: "available" }) });
      const start = vi.fn(async () => ({ on: () => () => {}, stop: vi.fn(), stats: () => ({ candidates: 0, audioEvents: 0, throttled: false }) }));
      const none = vi.fn((_db: unknown, _hid: string, cb: (x: never[]) => void) => (cb([]), () => {}));
      const { unmount } = render(
        <MemoryRouter>
          <HubScreen deps={{ manager, router, hid: "h1", start: start as never, watchEvents: none as never, watchRules: none as never, demo }} />
        </MemoryRouter>,
      );
      const tile = await screen.findByRole("article", { name: /Living room camera/ });
      expect(tile).toHaveAttribute("data-source-id", "demo-living");
      const card = screen.queryByRole("region", { name: "What to watch" });
      if (demo) expect(card).toHaveTextContent(/Unattended fire\s*Living room/);
      else expect(card).toBeNull();
      router.stop();
      unmount();
    }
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
    // Said up front on the empty hub, and again beside the disabled choice.
    expect(await screen.findByText(/Sign in with Google to pair a phone as a camera\./)).toBeInTheDocument();
    // The grid is hidden when empty, so its add tile is not offered twice.
    expect(screen.getAllByRole("button", { name: "Add a camera" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Add a camera" }));
    expect(screen.getByRole("button", { name: /^A phone/ })).toBeDisabled();
    expect(screen.getByText("Sign in with Google to pair a phone.")).toBeInTheDocument();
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
      expect(screen.getByText("Cloud AI is paused by the owner. Checks on this laptop keep running.")).toBeInTheDocument();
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
    const text = "This page isn't a secure context (open it at http://localhost), so sound checks, ping and the one-tab lock won't work.";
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
    await waitFor(() => expect(screen.queryByText(/Sound is off/)).toBeNull());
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
    await screen.findByRole("button", { name: "Edit rules" });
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
    await screen.findByRole("button", { name: "Edit rules" });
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
    expect(screen.getByText("You get this hub's alerts. The hub runs on the owner's account.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /alerts/i })).toHaveAttribute("href", "/alerts");
    expect(mocks.pickRouter).not.toHaveBeenCalled();
  });
});

describe("HubScreen ICE servers (P81)", () => {
  const renderOwnerHub = (anonymous: boolean) => {
    mocks.ice.mockClear();
    mocks.noRouter = true;
    mocks.household = { status: "ready", household: { id: "s", anonymous } };
    render(
      <MemoryRouter>
        <HubScreen />
      </MemoryRouter>,
    );
  };
  it("a guest hub never asks for phone-pairing servers", () => {
    renderOwnerHub(true);
    expect(mocks.ice).not.toHaveBeenCalled();
  });
  it("an owner hub warms the phone-pairing servers once", () => {
    renderOwnerHub(false);
    expect(mocks.ice).toHaveBeenCalledTimes(1);
  });
  afterEach(() => {
    mocks.noRouter = false;
  });
});

describe("HubScreen guest cloud budgets (P125)", () => {
  const renderHub = (anonymous: boolean) => {
    mocks.noRouter = true;
    mocks.household = { status: "ready", household: { id: "s", anonymous } };
    return render(
      <MemoryRouter>
        <HubScreen />
      </MemoryRouter>,
    );
  };
  afterEach(() => {
    mocks.noRouter = false;
    setGuestCaps(false);
  });
  it("a guest hub counts cloud frames in the demo budgets, and stops when it closes", () => {
    const { unmount } = renderHub(true);
    expect(guestCaps()).toBe(true);
    unmount();
    expect(guestCaps()).toBe(false);
  });
  it("a signed-in hub keeps the daily frame cap", () => {
    setGuestCaps(true);
    renderHub(false);
    expect(guestCaps()).toBe(false);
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

  it("the header carries the model status; sound switches go to the header menu's Settings (owner 2026-11-28)", async () => {
    const { container } = render(
      <HeaderSlotProvider>
        <header>
          <HeaderSlot />
          <HeaderMenuProbe />
        </header>
        <HubScreen deps={deps(scriptedRouter(running(0)))} />
      </HeaderSlotProvider>,
    );
    const header = screen.getByRole("banner");
    await waitFor(() => expect(within(header).getByText("Gemini Nano ready")).toBeInTheDocument());
    // Rules and Add a camera moved into the page: a Rules card and an add tile under it.
    for (const name of ["Rules", "Add a camera", "Sound", "Sounds"]) expect(within(header).queryByRole("button", { name })).toBeNull();
    expect(screen.getByRole("region", { name: "Rules" })).toBeInTheDocument();
    expect(container.querySelector(".hub-rules-col .tile-add")).not.toBeNull();
    expect(container.querySelector(".hub-bar")).toBeNull();
  });

  it("the Settings menu holds sound on/off and read critical alerts aloud (P78)", async () => {
    render(
      <HeaderSlotProvider>
        <HeaderMenuProbe />
        <HubScreen deps={deps(scriptedRouter(running(0)))} />
      </HeaderSlotProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Settings" }));
    const menu = screen.getByRole("menu", { name: "Settings" });
    expect(within(menu).getByRole("menuitemcheckbox", { name: "Read critical alerts aloud" })).toBeInTheDocument();
    expect(within(menu).getByText(/alarms and (rule )?sounds/i)).toBeInTheDocument();
  });

  it("keeps monitoring while the rules drawer is open", async () => {
    const router = scriptedRouter(running(1));
    render(<HubScreen deps={deps(router)} />);
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(2));
    expect(screen.getByText(/^1 check on this laptop ·/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit rules" }));
    act(() => router.set(running(2)));
    expect(screen.getByRole("dialog", { name: "Rules" })).toBeInTheDocument();
    expect(screen.getByText(/^2 checks on this laptop ·/)).toBeInTheDocument();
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

/** Stands in for the layout's hamburger: shows what the hub put in the menu's Settings group. */
function HeaderMenuProbe() {
  const settings = useHeaderSettings();
  return (
    <Menu label="Settings" buttonLabel="Settings">
      {settings}
    </Menu>
  );
}
