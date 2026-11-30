// P129: the in-app mark is the app icon (P128): a phone camera under two signal arcs, not the lantern.
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NodeEmptyArt } from "../node/NodeEmptyArt";
import { Mark } from "./Mark";

const LANTERN_FLAME = "M16 13.8"; // the old lantern's flame path

describe("Mark (P129)", () => {
  it("draws the phone and arcs, not the lantern", () => {
    const { container } = render(<Mark size={32} />);
    const svg = container.querySelector("svg")!;
    expect(svg.dataset.mark).toBe("phone-arcs");
    expect(svg.innerHTML).not.toContain(LANTERN_FLAME);
    expect(svg.querySelectorAll("path.mark-arc")).toHaveLength(2);
    expect(svg.querySelector("rect.mark-phone")).not.toBeNull();
  });
  it("colours the phone in --accent-line and the arcs in --flame, so it reads in both themes", () => {
    const { container } = render(<Mark />);
    expect(container.querySelector(".mark-phone")!.getAttribute("stroke")).toBe("var(--accent-line)");
    for (const arc of container.querySelectorAll(".mark-arc")) expect(arc.getAttribute("stroke")).toBe("var(--flame)");
  });
  it("stays decorative: hidden from assistive tech", () => {
    const { container } = render(<Mark />);
    expect(container.querySelector("svg")!.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("NodeEmptyArt (P129)", () => {
  it("shows the phone with signal arcs, not the lantern inside it", () => {
    const { container } = render(<NodeEmptyArt />);
    expect(container.innerHTML).not.toContain("M48 44.8"); // the old lantern flame
    expect(container.querySelectorAll(".mark-arc").length).toBeGreaterThanOrEqual(2);
  });
});
