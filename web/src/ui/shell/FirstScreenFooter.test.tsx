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
    expect(screen.getByText("Pictures stay home unless something is wrong.")).toBeInTheDocument();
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
    for (const name of [/Hub/, /Camera node/, /Alerts/]) expect(screen.getByRole("link", { name })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /try the demo/i })).not.toBeInTheDocument();
  });

  it("shows the demo button when given an action", () => {
    render(<MemoryRouter><ModePicker demo={{ label: "Try the demo", onClick: () => undefined }} /></MemoryRouter>);
    expect(screen.getByRole("button", { name: "Try the demo" })).toBeInTheDocument();
  });
});
