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
