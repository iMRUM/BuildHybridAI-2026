import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Empty, ErrorState, Loading } from "./states";
import { HouseholdError } from "../../household/HouseholdError";

describe("state components", () => {
  it("Loading is a status with its label", () => {
    render(<Loading label="Loading rules…" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading rules…");
  });

  it("Empty shows title, hint and runs its action", () => {
    const onClick = vi.fn();
    render(<Empty title="No custom rules yet" hint="Describe something to watch for." action={{ label: "New rule", onClick }} />);
    expect(screen.getByText("No custom rules yet")).toBeInTheDocument();
    expect(screen.getByText("Describe something to watch for.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "New rule" }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("ErrorState is an alert with Retry when given onRetry", () => {
    const onRetry = vi.fn();
    render(<ErrorState message="Couldn't load rules." onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load rules.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("ErrorState has no button without onRetry", () => {
    render(<ErrorState message="Nope" />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("HouseholdError renders as an alert and keeps the raw message as a tooltip", () => {
    render(<HouseholdError state={{ status: "error", kind: "denied", message: "raw msg" }} />);
    const el = screen.getByRole("alert");
    expect(el).toHaveTextContent("This device couldn't be verified.");
    expect(el).toHaveAttribute("title", "raw msg");
  });
});
