import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { DemoEmptyHubAction } from "./DemoEmptyHubAction";

describe("DemoEmptyHubAction (P87)", () => {
  it("sends a guest's empty hub to the demo camera picker", () => {
    render(
      <MemoryRouter>
        <DemoEmptyHubAction />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: "Pick demo cameras" })).toHaveAttribute("href", "/demo/cameras");
  });
});
