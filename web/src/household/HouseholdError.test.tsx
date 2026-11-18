import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { HouseholdError } from "./HouseholdError";

describe("HouseholdError", () => {
  it("shows the plain-language text, not the raw Firebase message", () => {
    render(<HouseholdError state={{ status: "error", kind: "denied", message: "Missing or invalid App Check token." }} />);
    expect(
      screen.getByText("This device couldn't be verified. Reload the page, or try another browser."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/App Check token/)).not.toBeInTheDocument();
  });
});
