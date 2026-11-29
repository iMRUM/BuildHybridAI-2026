import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HYBRID_DETAILS_OPENED, HybridPanel, OPEN_HYBRID_DETAILS } from "./HybridPanel";
import { emptySnapshot, type HubRouterSnapshot } from "./routerPort";

const connected = (): HubRouterSnapshot => ({ ...emptySnapshot({ state: "available" }), connected: true, state: "running" });

afterEach(cleanup);

describe("HybridPanel window events (P38)", () => {
  it("opens on the window event", () => {
    render(<HybridPanel snap={connected()} compact />);
    act(() => void window.dispatchEvent(new Event(OPEN_HYBRID_DETAILS)));
    expect(screen.getByRole("button", { name: "Hide details" }).getAttribute("aria-expanded")).toBe("true");
  });

  it("ignores the open event while it shows nothing (paused, nothing heard)", () => {
    const heard = vi.fn();
    window.addEventListener(HYBRID_DETAILS_OPENED, heard);
    const paused: HubRouterSnapshot = { ...emptySnapshot({ state: "unavailable" }), connected: true, state: "paused" };
    const { container, rerender } = render(<HybridPanel snap={paused} compact />);
    expect(container.textContent).toBe("");
    act(() => void window.dispatchEvent(new Event(OPEN_HYBRID_DETAILS)));
    expect(heard).not.toHaveBeenCalled();
    // Once it shows (cloud checks on), it has not popped open by itself.
    rerender(<HybridPanel snap={{ ...paused, state: "cloud-vision" }} compact />);
    expect(screen.getByRole("button", { name: "How it decided" })).toBeInTheDocument();
    expect(heard).not.toHaveBeenCalled();
    window.removeEventListener(HYBRID_DETAILS_OPENED, heard);
  });

  it("announces opening", () => {
    const heard = vi.fn();
    window.addEventListener(HYBRID_DETAILS_OPENED, heard);
    render(<HybridPanel snap={connected()} compact />);
    fireEvent.click(screen.getByRole("button", { name: "How it decided" }));
    fireEvent.click(screen.getByRole("button", { name: "Hide details" }));
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener(HYBRID_DETAILS_OPENED, heard);
  });
});
