import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Timestamp } from "firebase/firestore";
import { MemoryRouter, Route, Routes } from "react-router";
import { readFileSync } from "node:fs";
vi.mock("../uiSounds", async (orig) => ({ ...(await orig<typeof import("../uiSounds")>()), playUiSound: vi.fn() }));
import { playUiSound } from "../uiSounds";

const alertsCss = readFileSync(`${process.cwd()}/src/ui/alerts/alerts.css`, "utf8");
import { afterEach, describe, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";
import type { PushSupport } from "../../alerts/push";
import { AuthProvider } from "../../auth/AuthProvider";
import type { EventDoc } from "../../rules/model";
import { cv, dv, event } from "../hub/fixtures.test-util";
import { event as baseEvent } from "../hub/fixtures.test-util";
import { AlertDetail } from "./AlertDetail";
import { AlertsScreen, type AlertsDeps } from "./AlertsScreen";

const NOW = 1_000_000 + 5_000;
const auth = { user: { uid: "u1" } as User, loading: false };
const messaging = vi.fn(async () => ({}) as never);
const clock = () => NOW;

afterEach(() => vi.restoreAllMocks());

function feed(events: EventDoc[], extra: AlertsDeps = {}) {
  const deps: AlertsDeps = {
    hid: "u1",
    watchEvents: ((_db: unknown, _hid: string, cb: (e: EventDoc[]) => void) => {
      cb(events);
      return () => {};
    }) as never,
    messaging,
    pushSupport: (() => "default") as never,
    enablePush: vi.fn(async () => "granted" as PushSupport),
    onForeground: async () => () => {},
    now: clock,
    ...extra,
  };
  render(
    <AuthProvider value={auth}>
      <MemoryRouter>
        <AlertsScreen deps={deps} />
      </MemoryRouter>
    </AuthProvider>,
  );
  return deps;
}

function detail(path: string, ev: EventDoc | null | (() => EventDoc | null), extra: Record<string, unknown> = {}) {
  let push: (e: EventDoc | null) => void = () => {};
  const ack = vi.fn(async () => {});
  const deps = {
    hid: "u1",
    watchEvent: ((_db: unknown, _h: string, _id: string, cb: (e: EventDoc | null) => void) => {
      push = cb;
      cb(typeof ev === "function" ? ev() : ev);
      return () => {};
    }) as never,
    ack,
    loadSnapshot: vi.fn(async () => ({ kind: "expired" as const })),
    loadClip: vi.fn(async () => ({ kind: "expired" as const })),
    now: clock,
    ...extra,
  };
  const view = render(
    <AuthProvider value={auth}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/alerts/:hid/:eventId" element={<AlertDetail deps={deps} />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
  return { ack, push: (e: EventDoc | null) => act(() => push(e)), deps, ...view };
}

describe("push card", () => {
  it("shows the enable card and registers on tap", async () => {
    const deps = feed([]);
    const btn = await screen.findByRole("button", { name: "Enable alerts" });
    expect(screen.getByText(/Get a notification on this phone/)).toBeTruthy();
    fireEvent.click(btn);
    expect(deps.enablePush).toHaveBeenCalledWith("u1", "u1");
    expect(await screen.findByText("Alerts are on for this device.")).toBeTruthy();
  });

  it("is a slim strip above the feed, not a big card (P78)", async () => {
    feed([]);
    const btn = await screen.findByRole("button", { name: "Enable alerts" });
    expect(btn.closest(".push-card")).toHaveClass("push-strip");
  });

  it("explains blocked and unsupported", async () => {
    feed([], { pushSupport: (() => "denied") as never });
    expect(await screen.findByText(/Notifications are blocked/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Enable alerts" })).toBeNull();
  });

  it("explains unsupported when messaging is missing", async () => {
    const seen: boolean[] = [];
    feed([], {
      messaging: async () => null,
      pushSupport: ((env: { messagingSupported: boolean }) => {
        seen.push(env.messagingSupported);
        return "unsupported";
      }) as never,
    });
    expect(await screen.findByText(/can't receive push alerts/)).toBeTruthy();
    expect(seen).toEqual([false]);
    expect(screen.queryByRole("button", { name: "Enable alerts" })).toBeNull();
  });

  it("shows an error line when enabling fails", async () => {
    feed([], { enablePush: vi.fn(async () => Promise.reject(new Error("boom"))) });
    fireEvent.click(await screen.findByRole("button", { name: "Enable alerts" }));
    expect(await screen.findByText("Couldn't enable alerts: boom")).toBeTruthy();
  });

  it("refreshes the token on mount when already granted", async () => {
    const refreshPush = vi.fn(async () => "granted" as PushSupport);
    const deps = feed([], { pushSupport: (() => "granted") as never, refreshPush });
    expect(await screen.findByText("Alerts are on for this device.")).toBeTruthy();
    await waitFor(() => expect(refreshPush).toHaveBeenCalledWith("u1", "u1"));
    expect(refreshPush).toHaveBeenCalledTimes(1);
    expect(deps.enablePush).not.toHaveBeenCalled();
  });

  it("does not refresh when not granted", async () => {
    const refreshPush = vi.fn(async () => "default" as PushSupport);
    feed([], { refreshPush });
    await screen.findByRole("button", { name: "Enable alerts" });
    expect(refreshPush).not.toHaveBeenCalled();
  });

  it("shows the error and a retry button when the refresh fails", async () => {
    const refreshPush = vi.fn(async () => Promise.reject(new Error("No push token")));
    const enablePush = vi.fn(async () => "granted" as PushSupport);
    feed([], { pushSupport: (() => "granted") as never, refreshPush, enablePush });
    expect(await screen.findByText("Couldn't enable alerts: No push token")).toBeTruthy();
    expect(screen.queryByText("Alerts are on for this device.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Enable alerts" }));
    expect(enablePush).toHaveBeenCalledWith("u1", "u1");
    expect(await screen.findByText("Alerts are on for this device.")).toBeTruthy();
    expect(screen.queryByText(/Couldn't enable alerts/)).toBeNull();
  });

  it("disables the button while a request is pending", async () => {
    let done: (s: PushSupport) => void = () => {};
    const enablePush = vi.fn(() => new Promise<PushSupport>((r) => (done = r)));
    feed([], { enablePush });
    const btn = (await screen.findByRole("button", { name: "Enable alerts" })) as HTMLButtonElement;
    fireEvent.click(btn);
    await waitFor(() => expect(btn.disabled).toBe(true));
    fireEvent.click(btn);
    expect(enablePush).toHaveBeenCalledTimes(1);
    await act(async () => done("granted"));
    expect(await screen.findByText("Alerts are on for this device.")).toBeTruthy();
  });
});

describe("feed", () => {
  it("lists events newest first with ack badges and muted pending", async () => {
    feed([
      event({ id: "e3", ruleName: "Newest", alertText: "Smoke near the stove" }),
      event({
        id: "e2",
        ruleName: "Middle",
        ack: { by: "u1", at: Timestamp.fromMillis(1_001_000), kind: "false_alarm" },
      }),
      event({ id: "e1", ruleName: "Oldest", status: "pending", alertText: null }),
    ]);
    const links = await screen.findAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual([
      expect.stringContaining("Newest"),
      expect.stringContaining("Middle"),
      expect.stringContaining("Oldest"),
    ]);
    expect(links[0].getAttribute("href")).toBe("/alerts/u1/e3");
    expect(links[0].textContent).toContain("Smoke near the stove");
    expect(screen.getByText("False alarm")).toBeTruthy();
    expect(links[2].className).toContain("muted");
    // Fixed row structure: title and room, text, a meta line with the time, then the badges.
    expect(links[0].querySelector(".alert-row-title")?.textContent).toBe("Newest");
    expect(links[0].querySelector(".alert-meta")?.textContent).toMatch(/ · /);
    expect(links[1].querySelector(".alert-row-tags")?.textContent).toContain("False alarm");
    expect(links[0].className).not.toContain("muted");
  });

  it("puts open critical alerts under Needs you, with Seen it right there (P78)", async () => {
    const ack = vi.fn(async () => {});
    feed(
      [
        event({ id: "e3", ruleName: "Unattended fire", room: "Kitchen" }),
        event({ id: "e2", ruleName: "Cat on the counter", severity: "warning" }),
        event({ id: "e1", ruleName: "Fall", ack: { by: "u1", at: Timestamp.fromMillis(1_001_000), kind: "seen" } }),
      ],
      { ack },
    );
    const needs = await screen.findByRole("region", { name: "Needs you" });
    expect(within(needs).getByText("Unattended fire")).toBeInTheDocument();
    expect(within(needs).queryByText("Cat on the counter")).toBeNull();
    const earlier = screen.getByRole("region", { name: "Earlier" });
    expect(within(earlier).getByText("Cat on the counter")).toBeInTheDocument();
    expect(within(earlier).getByText("Fall")).toBeInTheDocument();
    fireEvent.click(within(needs).getByRole("button", { name: "Seen it" }));
    await waitFor(() => expect(ack).toHaveBeenCalledWith("u1", "e3", "seen"));
  });

  it("no Needs you when nothing is open (P78)", async () => {
    feed([event({ id: "a", severity: "warning" })]);
    await screen.findAllByRole("link");
    expect(screen.queryByRole("region", { name: "Needs you" })).toBeNull();
    expect(screen.getByRole("region", { name: "Earlier" })).toBeInTheDocument();
  });

  it("a pending (unconfirmed) critical stays in Earlier (P78)", async () => {
    feed([event({ id: "a", status: "pending" })]);
    await screen.findAllByRole("link");
    expect(screen.queryByRole("region", { name: "Needs you" })).toBeNull();
  });

  it("says when there are no alerts", async () => {
    feed([]);
    expect(await screen.findByText("No alerts yet.")).toBeTruthy();
  });

  it("shows an error with Retry that re-subscribes", async () => {
    const watch = vi.fn((_db: unknown, _hid: string, _cb: unknown, opts: { onError?: (e: Error) => void }) => {
      if (watch.mock.calls.length === 1) opts.onError?.(new Error("offline"));
      return () => {};
    });
    feed([], { watchEvents: watch as never });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Couldn't load alerts: offline");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(watch).toHaveBeenCalledTimes(2));
  });

  it("explains the empty feed", async () => {
    feed([]);
    expect(await screen.findByText("When something needs your attention, it shows up here.")).toBeTruthy();
  });

  it("marks where each alert was decided", async () => {
    feed([event({ id: "a", cloud: null }), event({ id: "b", cloud: cv(true) }), event({ id: "c", device: null, cloud: cv(true) })]);
    const links = await screen.findAllByRole("link");
    expect(links[0].querySelector(".badge-device")?.textContent).toBe("On the laptop");
    expect(links[1].querySelector(".badge-cloud")?.textContent).toBe("Cloud confirmed");
    expect(links[2].querySelector(".badge-cloud")?.textContent).toBe("Heard in the cloud");
  });

  it("unanswered critical rows are open, answered ones quiet", async () => {
    feed([
      event({ id: "a" }),
      event({ id: "b", ack: { by: "u1", at: Timestamp.fromMillis(1_001_000), kind: "seen" } }),
      event({ id: "c", severity: "warning" }),
    ]);
    const links = await screen.findAllByRole("link");
    expect(links[0].className).toContain("open");
    expect(links[1].className).not.toContain("open");
    expect(links[2].className).not.toContain("open");
  });

  it("has no uppercase severity label", async () => {
    feed([event({ id: "a" })]);
    await screen.findAllByRole("link");
    expect(screen.queryByText("critical")).toBeNull();
  });

  it("shows a dismissible banner for a foreground push", async () => {
    let fire: (t: string) => void = () => {};
    feed([], {
      onForeground: async (cb) => {
        fire = cb;
        return () => {};
      },
    });
    await screen.findByText("No alerts yet.");
    act(() => fire("Unattended fire — Kitchen"));
    expect(screen.getByText(/New alert: Unattended fire — Kitchen/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(/New alert:/)).toBeNull();
  });
});

describe("read aloud (P35)", () => {
  it("read aloud speaks the alert text and shows progress", async () => {
    let done!: () => void;
    const speak = vi.fn(() => new Promise<void>((r) => (done = r)));
    detail("/alerts/u1/e1", event({ alertText: "Smoke near the stove" }), { speak });
    fireEvent.click(await screen.findByRole("button", { name: "Read aloud" }));
    expect(speak).toHaveBeenCalledWith("Smoke near the stove");
    expect(screen.getByRole("button", { name: "Speaking…" })).toBeDisabled();
    done();
    expect(await screen.findByRole("button", { name: "Read aloud" })).toBeEnabled();
  });

  it("shows an error when speaking fails", async () => {
    const speak = vi.fn(async () => Promise.reject(new Error("speech limit")));
    detail("/alerts/u1/e1", event({ alertText: "Smoke" }), { speak });
    fireEvent.click(await screen.findByRole("button", { name: "Read aloud" }));
    expect(await screen.findByText(/Couldn't read it aloud: speech limit/)).toBeTruthy();
  });

  it("has no Read aloud button without alert text", async () => {
    detail("/alerts/u1/e1", event({ alertText: null }));
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("button", { name: "Read aloud" })).toBeNull();
  });
});

describe("detail", () => {
  it("leads with a severity header holding the rule name, room and time", async () => {
    detail("/alerts/u1/e1", event({ severity: "critical" }));
    const h1 = await screen.findByRole("heading", { level: 1 });
    const head = h1.closest(".alert-head");
    expect(head?.className).toContain("sev-critical");
    expect(head?.textContent).toContain("Critical alert");
    expect(head?.textContent).toContain("Kitchen · ");
  });

  it("critical detail shows the red block with room, clock time, age, title and text (P78)", async () => {
    detail("/alerts/u1/e1", event({ severity: "critical" }));
    const head = (await screen.findByRole("heading", { level: 1, name: "Unattended fire" })).closest(".alert-head");
    const time = new Date(1_000_000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    expect(head?.querySelector(".alert-meta")?.textContent).toBe(`Kitchen · ${time} · 5 s ago`);
    expect(head?.textContent).toContain("Smoke near the stove");
    expect(screen.queryByText(/^critical$/i)).toBeNull();
  });

  it("the red block holds the picture; answers sit in a bar at the bottom (P78)", async () => {
    detail("/alerts/u1/e1", event({ severity: "critical" }));
    const block = (await screen.findByRole("heading", { level: 1 })).closest(".alert-block")!;
    expect(block).toHaveClass("crit");
    expect(block.querySelector(".alert-media")).not.toBeNull();
    expect(block.querySelectorAll(".alert-media")).toHaveLength(1);
    const answers = document.querySelector(".alert-answers")!;
    expect(answers).toContainElement(screen.getByRole("button", { name: "Seen it" }));
    expect(answers).toContainElement(screen.getByRole("button", { name: "False alarm" }));
    expect(screen.getByRole("button", { name: "Read aloud" })).toHaveClass("link");
  });

  it("a warning has no red block and no Critical alert label", async () => {
    detail("/alerts/u1/e1", event({ severity: "warning" }));
    const head = (await screen.findByRole("heading", { level: 1 })).closest(".alert-head");
    expect(head?.className).toContain("sev-warning");
    expect(head?.closest(".alert-block")).not.toHaveClass("crit");
    expect(screen.queryByText("Critical alert")).toBeNull();
    expect(document.querySelector(".escalation")).toBeNull();
  });

  it("acks Seen it once", async () => {
    const { ack, push } = detail("/alerts/u1/e1", event());
    fireEvent.click(await screen.findByRole("button", { name: "Seen it" }));
    expect(ack).toHaveBeenCalledWith("u1", "e1", "seen");
    expect(ack).toHaveBeenCalledTimes(1);
    await waitFor(() => expect((screen.getByRole("button", { name: "Seen it" }) as HTMLButtonElement).disabled).toBe(false));
    push(event({ ack: { by: "u1", at: Timestamp.fromMillis(1_001_000), kind: "seen" } }));
    expect(screen.queryByRole("button", { name: "Seen it" })).toBeNull();
    expect(screen.queryByRole("button", { name: "False alarm" })).toBeNull();
    expect(screen.getByText(/Marked Seen/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "All alerts" })).toBeTruthy();
  });

  it("shows where it was decided as teal → blue chips with scores (P78)", async () => {
    const a = detail("/alerts/u1/e1", event({ device: { ...dv, confidence: 0.82 }, cloud: cv(true) }));
    expect(await screen.findByText("On the laptop · 82%")).toHaveClass("where-device");
    expect(screen.getByText("Cloud confirmed · 90%")).toHaveClass("where-cloud");
    a.unmount();
    const b = detail("/alerts/u1/e1", event({ device: null, cloud: cv(false) }));
    expect(await screen.findByText("Cloud said no · 90%")).toHaveClass("where-cloud");
    expect(screen.queryByText(/On the laptop/)).toBeNull();
    b.unmount();
    detail("/alerts/u1/e1", event({ device: { ...dv, match: false, confidence: 0.3 }, cloud: null }));
    expect(await screen.findByText("On the laptop: no match · 30%")).toHaveClass("where-device");
  });

  it("shows uploading, stayed-home and expired states", async () => {
    const push = { type: "push" } as never;
    const a = detail("/alerts/u1/e1", event({ actions: [push], createdAt: Timestamp.fromMillis(NOW - 5_000) }));
    expect(await screen.findByText("The picture is on its way…")).toBeTruthy();
    a.unmount();

    const b = detail("/alerts/u1/e1", event({ actions: [] }));
    expect(await screen.findByText("No snapshot — this event's image stayed in the home.")).toBeTruthy();
    b.unmount();

    detail("/alerts/u1/e1", event({ actions: [push], snapshotPath: "households/u1/events/e1/snapshot.jpg" }));
    expect(await screen.findByText(/Snapshot expired/)).toBeTruthy();
  });

  it("revokes the snapshot object URL on unmount", async () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const loadSnapshot = vi.fn(async () => ({ kind: "loaded" as const, url: "blob:abc" }));
    const v = detail("/alerts/u1/e1", event({ snapshotPath: "households/u1/events/e1/snapshot.jpg" }), { loadSnapshot });
    await waitFor(() => expect(document.querySelector("img")?.getAttribute("src")).toBe("blob:abc"));
    expect(revoke).not.toHaveBeenCalled();
    v.unmount();
    expect(revoke).toHaveBeenCalledWith("blob:abc");
  });

  it("loads the snapshot once even when the loader is unstable and the screen re-renders", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
      const calls = vi.fn();
      const ev = event({ snapshotPath: "households/u1/events/e1/snapshot.jpg" });
      let n = 0;
      let tick = 0;
      const deps = {
        hid: "u1",
        watchEvent: ((_d: unknown, _h: string, _i: string, cb: (e: EventDoc | null) => void) => {
          cb(ev);
          return () => {};
        }) as never,
        ack: vi.fn(async () => {}),
        get loadSnapshot() {
          // a new function on every read, like the inline default in production
          return async (p: string) => {
            calls(p);
            return { kind: "loaded" as const, url: `blob:${n++}` };
          };
        },
        now: () => NOW + 1000 * ++tick, // moves each tick so the screen really re-renders
      };
      render(
        <AuthProvider value={auth}>
          <MemoryRouter initialEntries={["/alerts/u1/e1"]}>
            <Routes>
              <Route path="/alerts/:hid/:eventId" element={<AlertDetail deps={deps} />} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>,
      );
      await act(async () => {});
      expect(document.querySelector("img")?.getAttribute("src")).toBe("blob:0");
      await act(async () => {
        vi.advanceTimersByTime(30_000);
      });
      expect(calls).toHaveBeenCalledTimes(1);
      expect(revoke).not.toHaveBeenCalled();
      expect(document.querySelector("img")?.getAttribute("src")).toBe("blob:0");
    } finally {
      vi.useRealTimers();
    }
  });

  it("plays the escalation clip with the snapshot as its poster", async () => {
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const loadSnapshot = vi.fn(async () => ({ kind: "loaded" as const, url: "blob:snap" }));
    const loadClip = vi.fn(async () => ({ kind: "loaded" as const, url: "blob:clip" }));
    detail(
      "/alerts/u1/e1",
      event({ actions: [{ type: "escalate" }], snapshotPath: "households/u1/events/e1/snapshot.jpg", clipPath: "households/u1/events/e1/clip.webm" }),
      { loadSnapshot, loadClip },
    );
    const video = (await screen.findByLabelText("Clip: Unattended fire in Kitchen")) as HTMLVideoElement;
    await waitFor(() => expect(video.getAttribute("src")).toBe("blob:clip"));
    expect(loadClip).toHaveBeenCalledWith("households/u1/events/e1/clip.webm");
    expect(video.controls).toBe(true);
    expect(video.muted).toBe(true);
    expect(video.loop).toBe(true);
    expect(video.hasAttribute("playsinline")).toBe(true);
    await waitFor(() => expect(video.getAttribute("poster")).toBe("blob:snap"));
  });

  it("shows clip uploading for a fresh escalate event, nothing for push-only, and expired", async () => {
    const at = Timestamp.fromMillis(NOW - 5_000);
    const a = detail("/alerts/u1/e1", event({ actions: [{ type: "escalate" }], createdAt: at }));
    expect(await screen.findByText("The video clip is on its way…")).toBeTruthy();
    a.unmount();

    const b = detail("/alerts/u1/e1", event({ actions: [{ type: "push" }], createdAt: at }));
    await screen.findByText("The picture is on its way…");
    expect(screen.queryByText(/Clip/)).toBeNull();
    expect(document.querySelector("video")).toBeNull();
    b.unmount();

    detail("/alerts/u1/e1", event({ actions: [{ type: "escalate" }], clipPath: "households/u1/events/e1/clip.webm" }));
    expect(await screen.findByText("Clip expired (deleted after 7 days).")).toBeTruthy();
  });

  it("flips uploading to the image when snapshotPath arrives live", async () => {
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const loadSnapshot = vi.fn(async () => ({ kind: "loaded" as const, url: "blob:live" }));
    const push = { type: "push" } as never;
    const at = Timestamp.fromMillis(NOW - 5_000);
    const v = detail("/alerts/u1/e1", event({ actions: [push], createdAt: at }), { loadSnapshot });
    expect(await screen.findByText("The picture is on its way…")).toBeTruthy();
    v.push(event({ actions: [push], createdAt: at, snapshotPath: "households/u1/events/e1/snapshot.jpg" }));
    await waitFor(() => expect(document.querySelector("img")?.getAttribute("src")).toBe("blob:live"));
    expect(screen.queryByText("The picture is on its way…")).toBeNull();
  });

  it("shows an error when the snapshot loader rejects", async () => {
    detail("/alerts/u1/e1", event({ snapshotPath: "households/u1/events/e1/snapshot.jpg" }), {
      loadSnapshot: async () => Promise.reject(new Error("offline")),
    });
    expect(await screen.findByText(/Couldn't load the snapshot: offline/)).toBeTruthy();
  });

  it("refuses another household and missing events", async () => {
    const a = detail("/alerts/other/e1", event());
    expect(a.deps.watchEvent).toBeDefined();
    expect(await screen.findByText("This alert belongs to another household.")).toBeTruthy();
    a.unmount();
    detail("/alerts/u1/e1", null);
    expect(await screen.findByText("This alert no longer exists.")).toBeTruthy();
  });
});

describe("boxes on the snapshot (P74)", () => {
  const snapPath = "households/u1/events/e1/snapshot.jpg";
  const verdict = { match: true, confidence: 0.97, note: "flames", latencyMs: 900 };
  const loaded = () => vi.fn(async () => ({ kind: "loaded" as const, url: "blob:snap" }));
  const event = (p: Partial<EventDoc> = {}) => baseEvent({ actions: [{ type: "push" }], snapshotPath: snapPath, ...p });

  it("draws the cloud's labelled boxes over a loaded snapshot", async () => {
    detail("/alerts/u1/e1", event({ cloud: { ...verdict, boxes: "r|flame|100,200,500,600;p|person|0,0,900,300" } }), { loadSnapshot: loaded() });
    await screen.findByText("Boxes from the cloud check: flame, person");
    // P75: said once, by the visible caption; the overlay itself is hidden from screen readers.
    expect(screen.queryByLabelText(/Boxes from the cloud check/)).toBeNull();
    const overlay = document.querySelector<HTMLElement>(".box-overlay")!;
    expect(overlay.getAttribute("aria-hidden")).toBe("true");
    const boxes = overlay.querySelectorAll<HTMLElement>(".box");
    expect([...boxes].map((b) => b.textContent)).toEqual(["flame", "person"]);
    expect(boxes[0].className).toContain("box-rule");
    expect(boxes[1].className).toContain("box-person");
    expect(boxes[0].style).toMatchObject({ left: "20%", top: "10%", width: "40%", height: "40%" });
    expect(screen.getByText("Boxes from the cloud check: flame, person")).toBeTruthy();
    expect(overlay.closest(".snapshot-frame")?.querySelector("img")).toBeTruthy();
  });

  it("names two people once in the caption (P76)", async () => {
    detail("/alerts/u1/e1", event({ cloud: { ...verdict, boxes: "p|person|0,0,500,300;p|person|0,500,900,900" } }), { loadSnapshot: loaded() });
    expect(await screen.findByText("Boxes from the cloud check: person")).toBeTruthy();
  });

  it("keeps the same snapshot image when boxes arrive (P75)", async () => {
    const v = detail("/alerts/u1/e1", event({ cloud: verdict }), { loadSnapshot: loaded() });
    await waitFor(() => expect(document.querySelector(".snapshot img")).toBeTruthy());
    const img = document.querySelector(".snapshot img");
    v.push(event({ cloud: { ...verdict, boxes: "r|flame|100,200,500,600" } }));
    await screen.findByText("Boxes from the cloud check: flame");
    expect(document.querySelectorAll(".snapshot img")).toHaveLength(1);
    expect(document.querySelector(".snapshot img")).toBe(img);
    expect(document.querySelector(".box-overlay")).toBeTruthy();
  });

  it("renders today's snapshot with no boxes", async () => {
    for (const cloud of [null, verdict, { ...verdict, boxes: "garbage" }]) {
      const v = detail("/alerts/u1/e1", event({ cloud }), { loadSnapshot: loaded() });
      await waitFor(() => expect(document.querySelector(".snapshot img")).toBeTruthy());
      expect(document.querySelector(".box-overlay")).toBeNull();
      // P75: the frame is always there (one img either way); it holds nothing but the picture.
      expect(document.querySelector(".snapshot-frame")?.children).toHaveLength(1);
      expect(screen.queryByText(/Boxes from the cloud check/)).toBeNull();
      v.unmount();
    }
  });

  it("draws no boxes until the snapshot has loaded", async () => {
    detail("/alerts/u1/e1", event({ snapshotPath: null, cloud: { ...verdict, boxes: "r|flame|100,200,500,600" } }));
    expect(await screen.findByText("The picture is on its way…")).toBeTruthy();
    expect(document.querySelector(".box-overlay")).toBeNull();
  });
});

describe("escalation countdown", () => {
  const event = (p: Partial<EventDoc> = {}) => baseEvent({ actions: [{ type: "escalate" }], ...p });
  const household = (myRole: "primary" | "secondary" = "primary") => ({
    members: { u1: "primary" as const, u2: "secondary" as const },
    settings: { unattendedWindowSec: 120, escalateAfterSec: 60 },
    myRole,
  });
  const profiles = vi.fn((_db: unknown, _hid: string, cb: (p: { uid: string; displayName: string }[]) => void) => {
    cb([{ uid: "u1", displayName: "Me" }, { uid: "u2", displayName: "Dana" }]);
    return () => {};
  });
  afterEach(() => vi.useRealTimers());

  it("counts down to the backup contact, once a second", () => {
    vi.useFakeTimers();
    let t = NOW;
    detail("/alerts/u1/e1", event({ createdAt: Timestamp.fromMillis(NOW - 18_000) }), {
      household: household(),
      watchProfiles: profiles,
      now: () => t,
    });
    expect(document.querySelector(".escalation")?.textContent).toBe("If nobody answers, Dana gets this alert in 0:42.");
    t += 1000;
    act(() => vi.advanceTimersByTime(1000));
    expect(document.querySelector(".escalation")?.textContent).toContain("0:41");
  });

  it("the ticking countdown is not a live region (screen readers would read it every second)", () => {
    detail("/alerts/u1/e1", event({ createdAt: Timestamp.fromMillis(NOW - 18_000) }), {
      household: household(),
      watchProfiles: profiles,
    });
    const box = document.querySelector(".escalation")!;
    expect(box.getAttribute("role")).toBeNull();
    expect(box.getAttribute("aria-live")).toBeNull();
    expect(box.closest("[aria-live],[role=status]")).toBeNull();
  });

  it("no countdown on a critical alert without an escalate action", () => {
    detail("/alerts/u1/e1", event({ actions: [] }), { household: household(), watchProfiles: profiles });
    expect(document.querySelector(".escalation")).toBeNull();
  });

  it("a backup contact is told the alert comes to them", () => {
    detail("/alerts/u1/e1", event({ createdAt: Timestamp.fromMillis(NOW - 18_000) }), {
      household: { ...household("secondary"), members: { o: "primary", u1: "secondary" } },
      watchProfiles: profiles,
    });
    expect(document.querySelector(".escalation")?.textContent).toBe("If nobody answers, this comes to you in 0:42.");
  });

  it("hides the countdown once acked", () => {
    const { push } = detail("/alerts/u1/e1", event(), { household: household(), watchProfiles: profiles });
    expect(document.querySelector(".escalation")).not.toBeNull();
    push(event({ ack: { by: "u1", at: Timestamp.fromMillis(1_001_000), kind: "seen" } }));
    expect(document.querySelector(".escalation")).toBeNull();
    expect(screen.getByText(/Marked Seen/)).toBeTruthy();
  });

  it("says sent after escalation", () => {
    const at = 1_000_000 + 61_000;
    detail("/alerts/u1/e1", event({ escalatedAt: Timestamp.fromMillis(at) }), { household: household(), watchProfiles: profiles });
    const time = new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    expect(document.querySelector(".escalation")?.textContent).toBe(`Sent to Dana at ${time}.`);
  });

  it("says it couldn't reach the backup when no device had alerts on (P52)", () => {
    detail("/alerts/u1/e1", event({ escalatedAt: Timestamp.fromMillis(1_061_000), escalationResult: "no-devices" }), {
      household: household(),
      watchProfiles: profiles,
    });
    const text = document.querySelector(".escalation")?.textContent;
    expect(text).toBe("Couldn't reach Dana. Alerts aren't turned on on their phone.");
    expect(text).not.toContain("Sent to");
  });

  it("says phones, plural, when several backups could not be reached (P52)", () => {
    const two = vi.fn((_db: unknown, _hid: string, cb: (p: { uid: string; displayName: string }[]) => void) => {
      cb([{ uid: "u1", displayName: "Me" }, { uid: "u2", displayName: "Dana" }, { uid: "u3", displayName: "Sam" }]);
      return () => {};
    });
    detail("/alerts/u1/e1", event({ escalatedAt: Timestamp.fromMillis(1_061_000), escalationResult: "no-devices" }), {
      household: { ...household(), members: { u1: "primary", u2: "secondary", u3: "secondary" } },
      watchProfiles: two,
    });
    expect(document.querySelector(".escalation")?.textContent).toBe(
      "Couldn't reach your backup contacts. Alerts aren't turned on on their phones.",
    );
  });

  it("names who got it and who didn't (P60)", () => {
    const two = vi.fn((_db: unknown, _hid: string, cb: (p: { uid: string; displayName: string }[]) => void) => {
      cb([{ uid: "u1", displayName: "Me" }, { uid: "u2", displayName: "Dana" }, { uid: "u3", displayName: "Sam" }]);
      return () => {};
    });
    const at = 1_061_000;
    detail(
      "/alerts/u1/e1",
      event({ escalatedAt: Timestamp.fromMillis(at), escalationResult: "sent", escalationRecipients: { u2: "sent", u3: "no-devices" } }),
      { household: { ...household(), members: { u1: "primary", u2: "secondary", u3: "secondary" } }, watchProfiles: two },
    );
    const time = new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    expect(document.querySelector(".escalation")?.textContent).toBe(
      `Sent to Dana at ${time}. Couldn't reach Sam. Alerts aren't turned on on their phone.`,
    );
  });

  it("tells a backup contact it came to them when another backup was missed (P60)", () => {
    detail(
      "/alerts/u1/e1",
      event({ escalatedAt: Timestamp.fromMillis(1_061_000), escalationResult: "sent", escalationRecipients: { u1: "sent", u2: "failed" } }),
      { household: household("secondary"), watchProfiles: profiles },
    );
    expect(document.querySelector(".escalation")?.textContent).toBe("Nobody answered in time, so this came to you.");
  });

  it("says it couldn't reach the backup once the backend gave up (P52)", () => {
    detail("/alerts/u1/e1", event({ escalationResult: "failed" }), { household: household(), watchProfiles: profiles });
    expect(document.querySelector(".escalation")?.textContent).toBe("Couldn't reach Dana.");
  });

  it("tells a backup contact the alert did not reach their phone (P52)", () => {
    detail("/alerts/u1/e1", event({ escalatedAt: Timestamp.fromMillis(1_061_000), escalationResult: "no-devices" }), {
      household: household("secondary"),
      watchProfiles: profiles,
    });
    expect(document.querySelector(".escalation")?.textContent).toBe(
      "Nobody answered in time, but this didn't reach your phone. Alerts are off on it.",
    );
  });

  it("tells a backup contact it came to them", () => {
    detail("/alerts/u1/e1", event({ escalatedAt: Timestamp.fromMillis(1_061_000) }), {
      household: household("secondary"),
      watchProfiles: profiles,
    });
    expect(document.querySelector(".escalation")?.textContent).toBe("Nobody answered in time, so this came to you.");
  });

  it("with no backup contact, offers a primary the household link", () => {
    detail("/alerts/u1/e1", event());
    expect(document.querySelector(".escalation")?.textContent).toBe("No backup contact yet. Add one");
    expect(screen.getByRole("link", { name: "Add one" }).getAttribute("href")).toBe("/household");
  });

  it("guest: no profile subscription", () => {
    const spy = vi.fn(profiles);
    render(
      <AuthProvider value={{ user: { uid: "u1", isAnonymous: true } as User, loading: false }}>
        <MemoryRouter initialEntries={["/alerts/u1/e1"]}>
          <Routes>
            <Route
              path="/alerts/:hid/:eventId"
              element={
                <AlertDetail
                  deps={{
                    hid: "u1",
                    household: household(),
                    watchProfiles: spy as never,
                    watchEvent: ((_d: unknown, _h: string, _i: string, cb: (e: EventDoc | null) => void) => {
                      cb(event());
                      return () => {};
                    }) as never,
                    ack: vi.fn(async () => {}),
                    loadSnapshot: async () => ({ kind: "expired" as const }),
                    now: clock,
                  }}
                />
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    expect(spy).not.toHaveBeenCalled();
    expect(document.querySelector(".escalation")?.textContent).toContain("No backup contact yet.");
  });
});

describe("joined household", () => {
  const sAuth = { user: { uid: "s" } as User, loading: false };

  it("feed watches the owner's household and registers push as the member", async () => {
    const watchEvents = vi.fn((_db: unknown, _hid: string, cb: (e: EventDoc[]) => void) => {
      cb([]);
      return () => {};
    });
    const refreshPush = vi.fn(async () => {});
    render(
      <AuthProvider value={sAuth}>
        <MemoryRouter>
          <AlertsScreen
            deps={{
              hid: "o",
              watchEvents: watchEvents as never,
              messaging,
              pushSupport: (() => "granted") as never,
              enablePush: vi.fn(async () => "granted" as PushSupport),
              refreshPush: refreshPush as never,
              onForeground: async () => () => {},
              now: clock,
            }}
          />
        </MemoryRouter>
      </AuthProvider>,
    );
    await waitFor(() => expect(refreshPush).toHaveBeenCalledWith("o", "s"));
    expect(watchEvents.mock.calls[0][1]).toBe("o");
  });

  function detailAs(path: string) {
    render(
      <AuthProvider value={sAuth}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route
              path="/alerts/:hid/:eventId"
              element={
                <AlertDetail
                  deps={{
                    hid: "o",
                    watchEvent: ((_d: unknown, _h: string, _i: string, cb: (e: EventDoc | null) => void) => {
                      cb(event());
                      return () => {};
                    }) as never,
                    ack: vi.fn(async () => {}),
                    loadSnapshot: async () => ({ kind: "expired" as const }),
                    now: clock,
                  }}
                />
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
  }

  it("detail opens the owner's alert for a member", async () => {
    detailAs("/alerts/o/e1");
    expect(await screen.findByRole("button", { name: "Seen it" })).toBeTruthy();
    expect(screen.queryByText("This alert belongs to another household.")).toBeNull();
  });

  it("detail still refuses a different household", async () => {
    detailAs("/alerts/x/e1");
    expect(await screen.findByText("This alert belongs to another household.")).toBeTruthy();
  });
});

describe("voice check-in on the alert (P34)", () => {
  const fall = (extra: Partial<EventDoc> = {}) =>
    event({ ruleId: "person-fallen", ruleName: "Person fallen", createdAt: Timestamp.fromMillis(NOW - 5_000), ...extra });
  const at = Timestamp.fromMillis(NOW - 1_000);

  it("shows each outcome with the transcript line", async () => {
    const a = detail("/alerts/u1/e1", fall({ checkin: { outcome: "ok", transcript: "I'm fine, just slipped", at } }));
    expect(await screen.findByText("Check-in: says they're OK")).toBeTruthy();
    expect(screen.getByText("Heard: I'm fine, just slipped")).toBeTruthy();
    a.unmount();
    const b = detail("/alerts/u1/e1", fall({ checkin: { outcome: "needs-help", transcript: "help me", at } }));
    expect(await screen.findByText("Check-in: asked for help")).toBeTruthy();
    expect(screen.getByText("Heard: help me")).toBeTruthy();
    b.unmount();
    detail("/alerts/u1/e1", fall({ checkin: { outcome: "no-answer", transcript: "", at } }));
    expect(await screen.findByText("Check-in: no answer")).toBeTruthy();
    expect(screen.queryByText(/Heard:/)).toBeNull();
  });

  it("says it is checking in on a fresh fall with no result yet, and nothing once it is old", async () => {
    const a = detail("/alerts/u1/e1", fall());
    expect(await screen.findByText("Checking in by voice…")).toBeTruthy();
    a.unmount();
    detail("/alerts/u1/e1", fall({ createdAt: Timestamp.fromMillis(NOW - 61_000) }));
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByText(/Check-in|Checking in/)).toBeNull();
  });

  it("shows nothing about a check-in for other rules", async () => {
    detail("/alerts/u1/e1", event({ createdAt: Timestamp.fromMillis(NOW - 5_000) }));
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByText(/Check-in|Checking in/)).toBeNull();
  });
});

describe("no phone got it (P61)", () => {
  const copy = "No phone got this alert. Alerts aren't turned on on a main contact's phone.";

  it("the detail says no phone got the alert", async () => {
    detail("/alerts/u1/e1", event({ notifyResult: "no-devices" }));
    const line = await screen.findByText(copy);
    expect(line.getAttribute("role")).toBe("status");
  });

  it("the detail says nothing when the push went out, or on events from before P61", async () => {
    const a = detail("/alerts/u1/e1", event({ notifyResult: "sent" }));
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByText(/No phone got this alert/)).toBeNull();
    a.unmount();
    detail("/alerts/u1/e1", event());
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByText(/No phone got this alert/)).toBeNull();
  });

  it("the feed labels a row whose alert reached no phone", async () => {
    feed([event({ id: "e2", ruleName: "Missed", notifyResult: "no-devices" }), event({ id: "e1", ruleName: "Old" })]);
    const links = await screen.findAllByRole("link");
    expect(links[0].querySelector(".alert-row-tags")?.textContent).toContain("No phone alerted");
    expect(links[1].textContent).not.toContain("No phone alerted");
  });
});

describe("P43 polish", () => {
  afterEach(() => vi.useRealTimers());
  const escEvent = (p: Partial<EventDoc> = {}) => baseEvent({ actions: [{ type: "escalate" }], ...p });
  const hh = { members: { u1: "primary" as const, u2: "secondary" as const }, settings: { unattendedWindowSec: 120, escalateAfterSec: 60 }, myRole: "primary" as const };

  it("the snapshot reserves its space before it loads", async () => {
    detail("/alerts/u1/e1", baseEvent({ snapshotPath: "households/u1/events/e1/snapshot.jpg" }), {
      loadSnapshot: vi.fn(async () => ({ kind: "loaded" as const, url: "blob:x" })),
    });
    const img = await screen.findByRole("img", { name: /Snapshot/ });
    expect(img.getAttribute("width")).toBe("1280");
    expect(img.getAttribute("height")).toBe("720");
  });

  it("no clock ticks while the alert is being sent to the backup", () => {
    vi.useFakeTimers();
    const profiles = vi.fn((_db: unknown, _hid: string, cb: (p: { uid: string; displayName: string }[]) => void) => {
      cb([{ uid: "u2", displayName: "Dana" }]);
      return () => {};
    });
    detail("/alerts/u1/e1", escEvent({ createdAt: Timestamp.fromMillis(NOW - 120_000) }), { household: hh, watchProfiles: profiles });
    expect(screen.getByText(/Sending to Dana/)).toBeTruthy();
    // Only the detail screen's 5 s "ago" clock runs; the countdown's 1 s ticker is off.
    expect(vi.getTimerCount()).toBe(1);
  });

  it("the backup's name never flips from a placeholder: the box waits for profiles", () => {
    let push: (p: { uid: string; displayName: string }[]) => void = () => {};
    const profiles = vi.fn((_db: unknown, _hid: string, cb: typeof push) => {
      push = cb;
      return () => {};
    });
    detail("/alerts/u1/e1", escEvent({ createdAt: Timestamp.fromMillis(NOW - 18_000) }), { household: hh, watchProfiles: profiles });
    expect(screen.queryByText(/your backup contact/)).toBeNull();
    expect(screen.queryByText(/If nobody answers/)).toBeNull();
    act(() => push([{ uid: "u2", displayName: "Dana" }]));
    expect(screen.getByText(/Dana gets this alert/)).toBeTruthy();
  });
});

describe("P43 answered rows", () => {
  it("an answered warning row is marked answered, so it drops the warning bar", async () => {
    feed([
      event({ id: "w1", severity: "warning", ruleName: "Answered", ack: { by: "u1", at: Timestamp.fromMillis(1_001_000), kind: "seen" } }),
      event({ id: "w2", severity: "warning", ruleName: "Open" }),
    ]);
    const links = await screen.findAllByRole("link");
    expect(links[0].className).toContain("answered");
    expect(links[1].className).not.toContain("answered");
  });
  it("the stylesheet draws the warning bar only on unanswered rows", () => {
    expect(alertsCss).toMatch(/\.alert-row\.sev-warning:not\(\.answered\)\s*\{[^}]*inset 4px/);
  });
});

describe("P43 art and sounds on the phone", () => {
  it("an empty feed shows the drawn art", async () => {
    feed([]);
    await screen.findByText("No alerts yet.");
    expect(document.body.querySelector(".state-art svg")).not.toBeNull();
  });
  it("the alerts screen has a UI sounds switch, on by default and remembered", async () => {
    localStorage.clear();
    feed([]);
    const sw = await screen.findByRole("switch", { name: "UI sounds" });
    expect((sw as HTMLInputElement).checked).toBe(true);
    fireEvent.click(sw);
    expect(localStorage.getItem("hg.uiSounds")).toBe("off");
  });
  it("Seen it plays the soft chime once the ack is saved; False alarm does not", async () => {
    vi.mocked(playUiSound).mockClear();
    detail("/alerts/u1/e1", event());
    fireEvent.click(await screen.findByRole("button", { name: "Seen it" }));
    await waitFor(() => expect(playUiSound).toHaveBeenCalledWith("seen-it"));
    vi.mocked(playUiSound).mockClear();
    fireEvent.click(await screen.findByRole("button", { name: "False alarm" }));
    await act(async () => {});
    expect(playUiSound).not.toHaveBeenCalled();
  });
});

describe("a stuck send does not freeze the box (P43 final review)", () => {
  afterEach(() => vi.useRealTimers());
  it("'Sending to Dana…' still follows the detail screen's clock and ends after the escalation window", () => {
    vi.useFakeTimers();
    let t = NOW;
    const profiles = vi.fn((_db: unknown, _hid: string, cb: (p: { uid: string; displayName: string }[]) => void) => {
      cb([{ uid: "u2", displayName: "Dana" }]);
      return () => {};
    });
    const hh = { members: { u1: "primary" as const, u2: "secondary" as const }, settings: { unattendedWindowSec: 120, escalateAfterSec: 60 }, myRole: "primary" as const };
    detail("/alerts/u1/e1", baseEvent({ actions: [{ type: "escalate" }], createdAt: Timestamp.fromMillis(NOW - 120_000) }), {
      household: hh, watchProfiles: profiles, now: () => t,
    });
    expect(screen.getByText(/Sending to Dana/)).toBeTruthy();
    t = NOW + 2 * 3_600_000;
    act(() => vi.advanceTimersByTime(5_000));
    expect(screen.queryByText(/Sending to Dana/)).toBeNull();
  });
});

