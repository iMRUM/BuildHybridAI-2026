import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";
import { AuthProvider } from "../auth/AuthProvider";
import { DemoCameraPicker } from "./DemoCameraPicker";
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

  it("starts a new demo with the four home cameras selected", async () => {
    show({ current: async () => null, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
    expect(await screen.findByRole("button", { name: "Start with 4 cameras" })).toBeEnabled();
    for (const n of ["Unattended fire", "Fire, someone there", "Person fallen", "Cat on the counter"]) expect(card(n)).toHaveAttribute("aria-pressed", "true");
    expect(card("Dangerous waves")).toHaveAttribute("aria-pressed", "false");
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
    await screen.findByRole("button", { name: "Start with 4 cameras" });
    await userEvent.click(card("Smoke alarm"));
    expect(card("Smoke alarm")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Start with 5 cameras" })).toBeInTheDocument();
    await userEvent.click(card("Person fallen"));
    expect(screen.getByRole("button", { name: "Start with 4 cameras" })).toBeInTheDocument();
  });

  it("Clear disables the main button; Select all picks all fourteen and shows the note", async () => {
    show({ current: async () => null, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
    await screen.findByRole("button", { name: "Start with 4 cameras" });
    expect(screen.queryByText(NOTE)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByRole("button", { name: /Pick a camera/ })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(screen.getByRole("button", { name: "Start with 14 cameras" })).toBeEnabled();
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it("labels the three groups and puts each contrast pair in its group", async () => {
    show({ current: async () => null, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
    for (const g of ["At home", "Sounds", "Science & outdoors"]) expect(await screen.findByRole("heading", { name: g })).toBeInTheDocument();
    const outdoors = screen.getByRole("group", { name: "Science & outdoors" });
    expect(within(outdoors).getByRole("button", { name: /^Creek, calm day/ })).toHaveTextContent("Should stay quiet");
    expect(within(outdoors).getByRole("button", { name: /^Calm waves/ })).toBeInTheDocument();
  });

  it("toggles a card from the keyboard", async () => {
    show({ current: async () => null, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
    await screen.findByRole("button", { name: "Start with 4 cameras" });
    card("Baby crying").focus();
    await userEvent.keyboard(" ");
    expect(card("Baby crying")).toHaveAttribute("aria-pressed", "true");
  });

  it("applies once on a double click, in catalog order, then opens the hub once", async () => {
    let finish!: () => void;
    const apply = vi.fn(() => new Promise<void>((r) => (finish = r)));
    const go = vi.fn();
    show({ current: async () => null, apply, go, fetchFn: noFetch });
    await screen.findByRole("button", { name: "Start with 4 cameras" });
    await userEvent.click(card("Smoke alarm"));
    const start = screen.getByRole("button", { name: "Start with 5 cameras" });
    await userEvent.dblClick(start);
    finish();
    await vi.waitFor(() => expect(go).toHaveBeenCalledTimes(1));
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith(["demo-living", "demo-den", "demo-hallway", "demo-counter", "demo-smoke"]);
    expect(go).toHaveBeenCalledWith("/hub");
  });

  it("says why when applying fails and lets the judge try again", async () => {
    show({ current: async () => null, apply: async () => Promise.reject(new Error("offline")), go: vi.fn(), fetchFn: noFetch });
    await userEvent.click(await screen.findByRole("button", { name: "Start with 4 cameras" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't start the demo (offline)");
    expect(screen.getByRole("button", { name: "Start with 4 cameras" })).toBeEnabled();
  });

  it("plays each camera's clip on its card, muted and looping (owner, 2026-11-29)", async () => {
    show({ current: async () => null, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
    await screen.findByRole("button", { name: "Start with 4 cameras" });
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
      await screen.findByRole("button", { name: "Start with 4 cameras" });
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
    await screen.findByRole("button", { name: "Start with 4 cameras" });
    expect(screen.queryByRole("link", { name: "Back to the hub" })).toBeNull();
  });

  it("critique: each contrast pair's caption names its own rule", async () => {
    show({ current: async () => null, apply: vi.fn(), go: vi.fn(), fetchFn: noFetch });
    expect(await screen.findByText(/^Creek flooding: one rule, two scenes/)).toBeInTheDocument();
    expect(screen.getByText(/^Dangerous waves: one rule, two scenes/)).toBeInTheDocument();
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
