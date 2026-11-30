import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { CloudVerifier } from "../cloud";
import type { KV } from "./cap";
import { CloudVisionConsent } from "./CloudVisionConsent";
import type { NanoAvailability } from "./deviceModel";
import { HybridCounter } from "./HybridCounter";
import { DEMO_BANNER_LINE, NanoPauseBanner } from "./NanoPauseBanner";
import { AuthProvider } from "../../auth/AuthProvider";
import type { User } from "firebase/auth";
import { createRouter } from "./router";

function memKV(): KV {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
}

async function makeRouter(avail: NanoAvailability) {
  let a = avail;
  const router = createRouter({
    repos: {
      createEvent: async () => "e1",
      recordCloudVerdict: async () => {},
      failOpenEvent: async () => {},
      savePresence: async () => {},
      loadPresence: async () => [],
    },
    verifier: {} as CloudVerifier,
    device: async () => ({ text: "{}", tokens: null }),
    cloudVision: async () => ({ text: "{}", tokens: null }),
    availability: async () => a,
    kv: memKV(),
    setTimer: ((fn: () => void, ms: number) => setTimeout(fn, Math.min(ms, 5))) as unknown as typeof setTimeout,
  });
  await router.start();
  return { router, setAvail: (v: NanoAvailability) => (a = v) };
}

const settle = () => act(() => new Promise((r) => setTimeout(r, 20)));

describe("NanoPauseBanner", () => {
  it("shows when Nano is unavailable and hides when it is available", async () => {
    const { router } = await makeRouter("unavailable");
    const { unmount } = render(<NanoPauseBanner router={router} />);
    expect(screen.getByText(/Gemini Nano isn't available on this hub/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Download Gemini Nano/ })).not.toBeInTheDocument();
    unmount();

    const ok = await makeRouter("available");
    const { container } = render(<NanoPauseBanner router={ok.router} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("offers the download when the model is downloadable", async () => {
    const { router } = await makeRouter("downloadable");
    const onDownload = vi.fn(async () => {});
    render(<NanoPauseBanner router={router} onDownload={onDownload} />);
    await userEvent.click(screen.getByRole("button", { name: /Download Gemini Nano/ }));
    expect(onDownload).toHaveBeenCalled();
  });
});

describe("NanoPauseBanner in the demo (P14)", () => {
  const as = (isAnonymous: boolean, router: Parameters<typeof NanoPauseBanner>[0]["router"]) => (
    <AuthProvider value={{ user: { uid: "u", isAnonymous } as User, loading: false }}>
      <NanoPauseBanner router={router} />
    </AuthProvider>
  );
  it("tells a guest the cameras are bundled clips and how to see the rules fire", async () => {
    const { router } = await makeRouter("unavailable");
    render(as(true, router));
    expect(screen.getByText(DEMO_BANNER_LINE)).toBeInTheDocument();
  });
  it("P125: stays true when the guest added their own camera (never says the cameras are not theirs)", () => {
    expect(DEMO_BANNER_LINE).not.toMatch(/not your camera/i);
    expect(DEMO_BANNER_LINE).toMatch(/cloud/);
  });
  it("keeps the demo line in the hub's compact status strip", async () => {
    const { router } = await makeRouter("unavailable");
    render(
      <AuthProvider value={{ user: { uid: "u", isAnonymous: true } as User, loading: false }}>
        <NanoPauseBanner router={router} compact />
      </AuthProvider>,
    );
    expect(screen.getByText(DEMO_BANNER_LINE)).toBeInTheDocument();
  });
  it("says nothing about demo clips to a signed-in owner", async () => {
    const { router } = await makeRouter("unavailable");
    render(as(false, router));
    expect(screen.queryByText(DEMO_BANNER_LINE)).toBeNull();
  });
});

describe("CloudVisionConsent", () => {
  it("asks before turning cloud vision on, and turns it off", async () => {
    const { router } = await makeRouter("unavailable");
    render(<CloudVisionConsent router={router} />);
    await userEvent.click(screen.getByRole("button", { name: "Check cameras in the cloud…" }));
    expect(screen.getByText(/at most 1 frame every 10 seconds per camera and 300 frames a day/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(router.consent.get()).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Check cameras in the cloud…" }));
    await userEvent.click(screen.getByRole("button", { name: "Allow cloud checks" }));
    expect(router.consent.get()).not.toBeNull();
    await settle();
    await userEvent.click(screen.getByRole("button", { name: "Stop cloud checks" }));
    expect(router.consent.get()).toBeNull();
  });
});

describe("HybridCounter", () => {
  it("renders the counter text and latencies", async () => {
    const { router } = await makeRouter("available");
    act(() => {
      router.stats.record({
        at: 0,
        where: "device",
        kind: "frame-check",
        sourceName: "s",
        room: "r",
        ruleIds: [],
        outcome: "no-match",
        latencyMs: 5200,
        framesSent: 0,
      });
    });
    render(<HybridCounter router={router} />);
    await settle();
    expect(screen.getByText("1 on-device check · 0 cloud confirmations · 0 frames uploaded, all with cause")).toBeInTheDocument();
    expect(screen.getByText(/On-device median 5\.2 s/)).toBeInTheDocument();
  });
});
