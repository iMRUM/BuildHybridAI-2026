import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { Menu, MenuItem, MenuLink } from "./Menu";

function setup(onSelect = vi.fn()) {
  render(
    <MemoryRouter>
      <p>outside</p>
      <Menu label="Account" buttonLabel="Guest ▾">
        <MenuItem onSelect={onSelect}>Sign out</MenuItem>
        <MenuLink to="/">Switch mode</MenuLink>
      </Menu>
    </MemoryRouter>,
  );
  return { button: screen.getByRole("button", { name: "Account" }), onSelect };
}

describe("Menu", () => {
  it("opens on click and lists items", async () => {
    const { button } = setup();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(button).toHaveAttribute("aria-haspopup", "menu");
    expect(button).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Switch mode" })).toBeInTheDocument();
  });

  it("Escape closes and returns focus to the button", async () => {
    const { button } = setup();
    await userEvent.click(button);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(button).toHaveFocus();
  });

  it("outside click closes", async () => {
    const { button } = setup();
    await userEvent.click(button);
    await userEvent.click(screen.getByText("outside"));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("selecting an item runs it and closes", async () => {
    const { button, onSelect } = setup();
    await userEvent.click(button);
    await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
