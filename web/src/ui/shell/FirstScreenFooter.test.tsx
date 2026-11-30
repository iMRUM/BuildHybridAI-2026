import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { FirstScreenFooter } from "./FirstScreenFooter";
import { ModePicker } from "./ModePicker";

describe("FirstScreenFooter (the Try the demo slot P14 fills)", () => {
  it("renders nothing without an action", () => {
    const { container } = render(<FirstScreenFooter />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the button and the privacy line", () => {
    const onClick = vi.fn();
    render(<FirstScreenFooter action={{ label: "Try the demo", onClick }} />);
    fireEvent.click(screen.getByRole("button", { name: "Try the demo" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getByText("Pictures stay on your devices unless something is probably wrong.")).toBeInTheDocument();
  });

  it("disables the button while busy", () => {
    render(<FirstScreenFooter action={{ label: "Try the demo", onClick: () => undefined, busy: true }} />);
    expect(screen.getByRole("button", { name: "Try the demo" })).toBeDisabled();
  });
});

describe("ModePicker", () => {
  it("shows the three modes and no demo button by default", () => {
    render(<MemoryRouter><ModePicker /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "What is this device?" })).toBeInTheDocument();
    for (const name of [/Hub/, /Camera/, /Alerts/]) expect(screen.getByRole("link", { name })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /try the demo/i })).not.toBeInTheDocument();
  });

  it("on a phone, highlights Alerts and dims Hub with the reason, no tag (P78)", () => {
    render(<MemoryRouter><ModePicker phone /></MemoryRouter>);
    const alerts = screen.getByRole("link", { name: /Alerts/ });
    const hub = screen.getByRole("link", { name: /Hub/ });
    expect(alerts).toHaveClass("suggested");
    expect(hub).toHaveClass("dimmed");
    expect(hub).toHaveTextContent("Best on a laptop: it needs Chrome's on-device AI");
    expect(screen.queryByText(/Suggested/)).toBeNull();
  });

  it("on a laptop, highlights Hub and dims nothing (P78)", () => {
    render(<MemoryRouter><ModePicker phone={false} /></MemoryRouter>);
    expect(screen.getByRole("link", { name: /Hub/ })).toHaveClass("suggested");
    expect(document.querySelector(".dimmed")).toBeNull();
    expect(screen.getByRole("link", { name: /Hub/ })).toHaveTextContent("This laptop watches the cameras");
  });

  it("shows the lantern once: the header has it, the picker does not repeat it (P78)", () => {
    render(<MemoryRouter><ModePicker phone={false} /></MemoryRouter>);
    expect(document.querySelector(".first-mark")).toBeNull();
  });

  it("shows the demo button when given an action", () => {
    render(<MemoryRouter><ModePicker demo={{ label: "Try the demo", onClick: () => undefined }} /></MemoryRouter>);
    expect(screen.getByRole("button", { name: "Try the demo" })).toBeInTheDocument();
  });
});
