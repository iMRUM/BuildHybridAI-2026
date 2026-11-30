import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CAP_LIMITS, setCapLimits } from "../../inference/router/cap";
import { CloudStopBanner } from "./CloudStopBanner";

const LIMIT = "Daily cloud limit reached on this laptop (500 cloud calls). Cloud checks resume at midnight; checks on this laptop keep running.";
const PAUSED = "Cloud AI is paused by the owner. Checks on this laptop keep running.";
const caps = (allowed: boolean) => ({ canCall: () => allowed });

afterEach(() => {
  setCapLimits(DEFAULT_CAP_LIMITS);
  vi.useRealTimers();
});

describe("CloudStopBanner for a demo guest (P125)", () => {
  /** A guest's caps: calls allowed, and the two budgets as given. */
  const guest = (clips: number, own: number) => ({
    canCall: () => true,
    visionStop: () => (clips >= 10 && own >= 10 ? ("limit" as const) : null),
    guestFrames: () => ({ clips: { used: clips, limit: 10 }, own: { used: own, limit: 10 } }),
  });

  it("says the demo clips used their 10 frames while the guest's camera keeps going", () => {
    render(<CloudStopBanner caps={guest(10, 3)} vision ownCamera />);
    expect(screen.getByRole("status")).toHaveTextContent("The demo clips have used today's 10 cloud frames");
    expect(screen.getByRole("status")).toHaveTextContent("Your camera is still checked");
  });

  it("does not mention the guest's camera when there is none", () => {
    render(<CloudStopBanner caps={guest(10, 0)} vision />);
    expect(screen.getByRole("status")).toHaveTextContent("The demo clips have used today's 10 cloud frames");
    expect(screen.getByRole("status").textContent).not.toMatch(/your camera/i);
  });

  it("says the guest's camera used its 10 frames while the clips keep going", () => {
    render(<CloudStopBanner caps={guest(2, 10)} vision ownCamera />);
    expect(screen.getByRole("status")).toHaveTextContent("Your camera has used today's 10 cloud frames");
  });

  it("names both budgets and when they come back once both are spent", () => {
    render(<CloudStopBanner caps={guest(10, 10)} vision ownCamera />);
    const text = screen.getByRole("status").textContent ?? "";
    expect(text).toMatch(/10 for the clips/);
    expect(text).toMatch(/10 for your camera/);
    expect(text).toMatch(/resume at midnight/);
  });

  it("stays away while both budgets have frames left", () => {
    const { container } = render(<CloudStopBanner caps={guest(4, 4)} vision ownCamera />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("CloudStopBanner (P58)", () => {
  it("renders nothing while cloud calls are allowed", () => {
    const { container } = render(<CloudStopBanner caps={caps(true)} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("names the daily limit and when it resets", () => {
    render(<CloudStopBanner caps={caps(false)} />);
    expect(screen.getByRole("status")).toHaveTextContent(LIMIT);
  });

  it("says the owner paused the cloud, even at the limit", () => {
    setCapLimits({ ...DEFAULT_CAP_LIMITS, enabled: false });
    render(<CloudStopBanner caps={caps(false)} />);
    expect(screen.getByRole("status")).toHaveTextContent(PAUSED);
    expect(screen.getByRole("status").textContent).not.toMatch(/tomorrow|midnight/);
  });

  it("goes away within 30 s once the owner switches the cloud back on", () => {
    vi.useFakeTimers();
    setCapLimits({ ...DEFAULT_CAP_LIMITS, enabled: false });
    render(<CloudStopBanner caps={caps(true)} />);
    expect(screen.getByRole("status")).toHaveTextContent(PAUSED);
    setCapLimits(DEFAULT_CAP_LIMITS);
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("without on-device checks it never claims they keep running", () => {
    setCapLimits({ ...DEFAULT_CAP_LIMITS, enabled: false });
    render(<CloudStopBanner caps={caps(true)} deviceChecks={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("Cloud AI is paused by the owner.");
    expect(screen.getByRole("status").textContent).not.toMatch(/keep running/);
  });

  it("without on-device checks the limit banner drops the on-device clause", () => {
    render(<CloudStopBanner caps={caps(false)} deviceChecks={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("Daily cloud limit reached on this laptop (500 cloud calls). Cloud checks resume at midnight.");
    expect(screen.getByRole("status").textContent).not.toMatch(/keep running/);
  });

  it("in cloud vision mode the daily frame limit shows the banner with the frame count", () => {
    const frames = { canCall: () => true, visionStop: () => "limit" as const };
    render(<CloudStopBanner caps={frames} vision deviceChecks={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("Daily cloud limit reached on this laptop (300 cloud frames). Cloud checks resume at midnight.");
  });

  it("re-reads when the router's decisions change", () => {
    let allowed = true;
    const live = { canCall: () => allowed };
    const { rerender } = render(<CloudStopBanner caps={live} tick={1} />);
    expect(screen.queryByRole("status")).toBeNull();
    allowed = false;
    rerender(<CloudStopBanner caps={live} tick={2} />);
    expect(screen.getByRole("status")).toHaveTextContent(LIMIT);
  });
});
