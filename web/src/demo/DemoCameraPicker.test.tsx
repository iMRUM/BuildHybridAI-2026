import { act, render, screen, within } from "@testing-library/react";
import { loadBindings, saveBinding } from "../sources/bindings";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";
import { AuthProvider } from "../auth/AuthProvider";
import { DemoCameraPicker, WAITING_NOTE } from "./DemoCameraPicker";
import { resetDemoClips } from "./clips";

const NOTE = "More cameras share the on-device and cloud checks, so each is checked less often.";

type Deps = Parameters<typeof DemoCameraPicker>[0];
function show(deps: Deps, user: Partial<User> | null = { uid: "g1", isAnonymous: true }) {
  render(
    <AuthProvider value={{ user: user as User | null, loading: false }}>
      <MemoryRouter>
        <DemoCameraPicker {...deps} />
      </MemoryRouter>
    </AuthProvider>,
  );
}
const card = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
const noFetch = async () => new Response("", { status: 404 });

describe("DemoCameraPicker (P87)", () => {
  beforeEach(() => resetDemoClips());

  it("starts a new demo with the showcase cameras selected (P125, owner)", async () => {
    show({ current: async () => null, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
    expect(await screen.findByRole("button", { name: "Start with 3 cameras" })).toBeEnabled();
    for (const n of ["Dangerous waves", "Calm waves", "Cat on the counter"]) expect(card(n)).toHaveAttribute("aria-pressed", "true");
    expect(card("Unattended fire")).toHaveAttribute("aria-pressed", "false");
  });

  it("shows the household's current cameras when changing them", async () => {
    const eight = ["demo-living", "demo-hallway", "demo-counter", "demo-nursery", "demo-lab", "demo-classroom", "demo-hillside", "demo-creek"];
    show({ current: async () => eight, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
    expect(await screen.findByRole("button", { name: "Show 8 cameras" })).toBeInTheDocument();
    expect(card("Fire, someone there")).toHaveAttribute("aria-pressed", "false");
    expect(card("Creek flooding")).toHaveAttribute("aria-pressed", "true");
  });

  it("toggles a card and the count follows", async () => {
    show({ current: async () => null, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
    await screen.findByRole("button", { name: "Start with 3 cameras" });
    await userEvent.click(card("Smoke alarm"));
    expect(card("Smoke alarm")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Start with 4 cameras" })).toBeInTheDocument();
    await userEvent.click(card("Cat on the counter"));
    expect(screen.getByRole("button", { name: "Start with 3 cameras" })).toBeInTheDocument();
  });

  it("Clear disables the main button; Select all picks all thirteen and shows the note", async () => {
    show({ current: async () => null, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
    await screen.findByRole("button", { name: "Start with 3 cameras" });
    expect(screen.queryByText(NOTE)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByRole("button", { name: /Pick a camera/ })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(screen.getByRole("button", { name: "Start with 13 cameras" })).toBeEnabled();
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it("labels the four groups, the showcase first, with the waves pair in it (P125)", async () => {
    show({ current: async () => null, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
    for (const g of ["Start here", "At home", "Sounds", "Science & outdoors"]) expect(await screen.findByRole("heading", { name: g })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Start here", "At home", "Sounds", "Science & outdoors"]);
    const showcase = screen.getByRole("group", { name: "Start here" });
    expect(within(showcase).getByRole("button", { name: /^Calm waves/ })).toHaveTextContent("Should stay quiet");
    expect(within(showcase).getByRole("button", { name: /^Cat on the counter/ })).toBeInTheDocument();
  });

  it("toggles a card from the keyboard", async () => {
    show({ current: async () => null, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
    await screen.findByRole("button", { name: "Start with 3 cameras" });
    card("Baby crying").focus();
    await userEvent.keyboard(" ");
    expect(card("Baby crying")).toHaveAttribute("aria-pressed", "true");
  });

  it("applies once on a double click, in catalog order, then opens the hub once", async () => {
    let finish!: () => void;
    const apply = vi.fn(() => new Promise<void>((r) => (finish = r)));
    const go = vi.fn();
    show({ current: async () => null, apply, go, fetchFn: noFetch });
    await screen.findByRole("button", { name: "Start with 3 cameras" });
    await userEvent.click(card("Smoke alarm"));
    const start = screen.getByRole("button", { name: "Start with 4 cameras" });
    await userEvent.dblClick(start);
    finish();
    await vi.waitFor(() => expect(go).toHaveBeenCalledTimes(1));
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith(["demo-waves", "demo-waves-calm", "demo-counter", "demo-smoke"]);
    expect(go).toHaveBeenCalledWith("/hub");
  });

  it("says why when applying fails and lets the judge try again", async () => {
    show({ current: async () => null, apply: async () => Promise.reject(new Error("offline")), go: vi.fn(), fetchFn: noFetch });
    await userEvent.click(await screen.findByRole("button", { name: "Start with 3 cameras" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't start the demo (offline)");
    expect(screen.getByRole("button", { name: "Start with 3 cameras" })).toBeEnabled();
  });

  it("plays each camera's clip on its card, muted and looping (owner, 2026-11-29)", async () => {
    show({ current: async () => null, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
    await screen.findByRole("button", { name: "Start with 3 cameras" });
    const video = card("Dangerous waves").querySelector("video")!;
    expect(video.autoplay).toBe(true);
    expect(video.loop).toBe(true);
    expect(video.muted).toBe(true);
    expect(video.getAttribute("src")).toMatch(/^\/demo\/p53\/gen-p53-dangerous-waves-.*\.mp4$/);
  });

  it("shows a still instead under reduced motion", async () => {
    const orig = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} })) as never;
    try {
      show({ current: async () => null, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
      await screen.findByRole("button", { name: "Start with 3 cameras" });
      expect(card("Dangerous waves").querySelector("video")!.autoplay).toBe(false);
    } finally {
      window.matchMedia = orig;
    }
  });

  it("critique: changing cameras offers a way back to the hub without applying", async () => {
    const apply = vi.fn();
    show({ current: async () => ["demo-living"], apply, go: vi.fn(), fetchFn: noFetch });
    expect(await screen.findByRole("link", { name: "Back to the hub" })).toHaveAttribute("href", "/hub");
    expect(apply).not.toHaveBeenCalled();
  });

  it("critique: a new demo has no back link", async () => {
    show({ current: async () => null, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
    await screen.findByRole("button", { name: "Start with 3 cameras" });
    expect(screen.queryByRole("link", { name: "Back to the hub" })).toBeNull();
  });

  it("critique: each contrast pair's caption names its own rule", async () => {
    show({ current: async () => null, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
    expect(await screen.findByText(/^Dangerous waves: one rule, two scenes/)).toBeInTheDocument();
    expect(screen.queryByText(/^Creek flooding: one rule/)).toBeNull();
  });

  it("final review: if the current cameras can't be read, it says so and retries instead of offering the default", async () => {
    let fail = true;
    const current = vi.fn(async () => {
      if (fail) throw new Error("offline");
      return ["demo-creek"];
    });
    show({ current, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
    expect(await screen.findByRole("alert")).toHaveTextContent(/Couldn't load your demo cameras/);
    expect(screen.queryByRole("button", { name: /Start with/ })).toBeNull();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Show 1 camera" })).toBeInTheDocument();
  });

  it("sends a signed-in (non-guest) user back to the start", async () => {
    show({ current: async () => null, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch }, { uid: "u1", isAnonymous: false });
    expect(screen.queryByRole("button", { name: /cameras/ })).toBeNull();
  });
});

describe("DemoCameraPicker: this device's camera (P125)", () => {
  beforeEach(() => {
    resetDemoClips();
    localStorage.clear();
  });

  const OWN = /^This device's camera/;
  const track = () => ({ stop: vi.fn(), getSettings: () => ({ deviceId: "cam-back" }) });
  /** A device with (or without) a camera; getUserMedia resolves when `grant` is called, or rejects on `deny`. */
  function device(withCamera: boolean) {
    const t = track();
    const stream = { getVideoTracks: () => [t], getTracks: () => [t] } as unknown as MediaStream;
    let grant!: () => void;
    let deny!: () => void;
    const getUserMedia = vi.fn(
      () =>
        new Promise<MediaStream>((res, rej) => {
          grant = () => res(stream);
          deny = () => rej(new DOMException("denied", "NotAllowedError"));
        }),
    );
    const media = {
      enumerateDevices: vi.fn(async () => (withCamera ? [{ kind: "videoinput", deviceId: "", label: "", groupId: "" }] : [])),
      getUserMedia,
    } as unknown as MediaDevices;
    return { media, getUserMedia, track: t, grant: () => act(() => grant()), deny: () => act(() => deny()) };
  }
  const notGranted = { query: vi.fn(async () => ({ state: "prompt" })) } as unknown as Permissions;
  const base = (d: ReturnType<typeof device>, extra: Partial<Deps> = {}) => ({
    current: async () => null,
    apply: vi.fn(async () => {}),
    go: vi.fn(),
    fetchFn: noFetch,
    media: d.media,
    permissions: notGranted,
    nano: async () => false,
    ...extra,
  });

  it("shows nothing about it on a device without a camera, and the showcase still has its three cards", async () => {
    const d = device(false);
    show(base(d));
    await screen.findByRole("button", { name: "Start with 3 cameras" });
    await act(async () => {});
    expect(screen.queryByText(/this device's camera|your camera/i)).toBeNull();
    expect(within(screen.getByRole("group", { name: "Start here" })).getAllByRole("button")).toHaveLength(3);
  });

  it("offers it first in the showcase, unticked, without asking for the camera", async () => {
    const d = device(true);
    show(base(d));
    const own = await screen.findByRole("button", { name: OWN });
    expect(own).toHaveAttribute("aria-pressed", "false");
    expect(within(screen.getByRole("group", { name: "Start here" })).getAllByRole("button")[0]).toBe(own);
    expect(d.getUserMedia).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Start with 3 cameras" })).toBeInTheDocument();
  });

  it("says where its checks run: the cloud with today's 10 frames without Nano, on-device with it", async () => {
    show(base(device(true)));
    expect(await screen.findByRole("button", { name: OWN })).toHaveTextContent("Cloud-checked · 10 frames a day");
  });

  it("critique: without Nano, says up front that the cloud checks the pictures under both daily budgets", async () => {
    show(base(device(true)));
    expect(
      await screen.findByText("This browser has no on-device AI, so pictures are checked in the cloud: 10 frames a day for the demo clips, 10 for your camera."),
    ).toBeInTheDocument();
  });

  it("critique: without Nano or a camera, names only the clips' budget", async () => {
    show(base(device(false)));
    expect(await screen.findByText("This browser has no on-device AI, so pictures are checked in the cloud: 10 frames a day for the demo clips.")).toBeInTheDocument();
  });

  it("critique: with Nano, no budget line", async () => {
    show(base(device(true), { nano: async () => true }));
    await vi.waitFor(() => expect(screen.getByRole("button", { name: OWN })).toHaveTextContent("On-device"));
    expect(screen.queryByText(/no on-device AI/)).toBeNull();
  });

  it("says on-device when Nano runs here", async () => {
    show(base(device(true), { nano: async () => true }));
    await vi.waitFor(() => expect(screen.getByRole("button", { name: OWN })).toHaveTextContent("On-device"));
  });

  it("Select all leaves it unticked (it would ask for the camera)", async () => {
    const d = device(true);
    show(base(d));
    await screen.findByRole("button", { name: OWN });
    await userEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(card("This device's camera")).toHaveAttribute("aria-pressed", "false");
    expect(d.getUserMedia).not.toHaveBeenCalled();
  });

  it("ticking asks for the camera; Start waits for the answer, then saves this device and adds the camera", async () => {
    const d = device(true);
    const deps = base(d);
    show(deps);
    await userEvent.click(await screen.findByRole("button", { name: OWN }));
    expect(d.getUserMedia).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("Allow camera access in the browser prompt");
    expect(screen.getByText(WAITING_NOTE)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start with 3 cameras" })).toBeDisabled();
    await d.grant();
    expect(card("This device's camera")).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Start with 4 cameras" }));
    await vi.waitFor(() => expect(deps.go).toHaveBeenCalledWith("/hub"));
    expect(deps.apply).toHaveBeenCalledWith(["demo-waves", "demo-waves-calm", "demo-counter", "demo-own-camera"]);
    expect(loadBindings()["demo-own-camera"]).toEqual({ videoDeviceId: "cam-back" });
    expect(d.track.stop).toHaveBeenCalled();
  });

  it("a blocked camera leaves the card unticked and says how to allow it", async () => {
    const d = device(true);
    show(base(d));
    await userEvent.click(await screen.findByRole("button", { name: OWN }));
    await d.deny();
    expect(card("This device's camera")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("status")).toHaveTextContent(/Camera blocked. Allow it from the icon in the address bar/);
    // The status is read out from its own region, not as part of the card's name.
    expect(card("This device's camera")).not.toHaveAccessibleName(/blocked/i);
    expect(card("This device's camera")).toHaveAccessibleDescription(/Camera blocked/);
    expect(screen.getByRole("button", { name: "Start with 3 cameras" })).toBeEnabled();
  });

  it("Change cameras shows it ticked without asking again, and Start keeps its saved device", async () => {
    saveBinding("demo-own-camera", { videoDeviceId: "cam-old" });
    const d = device(true);
    const deps = base(d, { current: async () => ["demo-waves", "demo-own-camera"] });
    show(deps);
    expect(await screen.findByRole("button", { name: "Show 2 cameras" })).toBeInTheDocument();
    expect(card("This device's camera")).toHaveAttribute("aria-pressed", "true");
    expect(d.getUserMedia).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Show 2 cameras" }));
    await vi.waitFor(() => expect(deps.apply).toHaveBeenCalledWith(["demo-waves", "demo-own-camera"]));
    expect(loadBindings()["demo-own-camera"]).toEqual({ videoDeviceId: "cam-old" });
  });

  it("leaving the picker stops the preview", async () => {
    const d = device(true);
    const { unmount } = showReturning(base(d));
    await userEvent.click(await screen.findByRole("button", { name: OWN }));
    await d.grant();
    unmount();
    expect(d.track.stop).toHaveBeenCalled();
  });
});

function showReturning(deps: Deps) {
  return render(
    <AuthProvider value={{ user: { uid: "g1", isAnonymous: true } as User, loading: false }}>
      <MemoryRouter>
        <DemoCameraPicker {...deps} />
      </MemoryRouter>
    </AuthProvider>,
  );
}
