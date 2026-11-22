import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { RouterDebugBody } from "./RouterDebugScreen";

describe("RouterDebugBody", () => {
  it('says "already running in another tab" when the hub lock is taken', () => {
    render(
      <MemoryRouter>
        <RouterDebugBody locked />
      </MemoryRouter>,
    );
    expect(screen.getByText("The hub is already running in another tab.")).toBeInTheDocument();
    expect(screen.queryByText("Starting…")).not.toBeInTheDocument();
  });
});
