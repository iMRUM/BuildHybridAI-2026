import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { Menu, MenuGroup, MenuItem, MenuLink, MenuRadio } from "./Menu";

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

  it("a tap or click opens with focus on the menu, not an item, so a stray Enter runs nothing (P89)", async () => {
    const { button, onSelect } = setup();
    await userEvent.click(button);
    expect(screen.getByRole("menu")).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(onSelect).not.toHaveBeenCalled();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toHaveFocus();
  });

  it("a group is named by its heading (P89)", async () => {
    render(
      <MemoryRouter>
        <Menu label="Menu" buttonLabel="☰">
          <MenuGroup label="This device">
            <MenuLink to="/">Change</MenuLink>
          </MenuGroup>
        </Menu>
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("group", { name: "This device" })).toContainElement(screen.getByRole("menuitem", { name: "Change" }));
  });

  it("opening from the keyboard moves focus to the first item; arrows move between items (final review I4)", async () => {
    const { button } = setup();
    button.focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Switch mode" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    expect(screen.getByRole("menuitem", { name: "Switch mode" })).toHaveFocus();
  });

  it("tabbing out closes it, so two menus never stack (final review I4)", async () => {
    render(
      <MemoryRouter>
        <Menu label="One" buttonLabel="1">
          <MenuItem onSelect={() => {}}>A</MenuItem>
        </Menu>
        <Menu label="Two" buttonLabel="2">
          <MenuItem onSelect={() => {}}>B</MenuItem>
        </Menu>
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: "One" }));
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Two" })).toHaveFocus();
    expect(screen.queryByRole("menuitem", { name: "A" })).toBeNull();
    await userEvent.keyboard("{Enter}");
    expect(screen.getAllByRole("menu")).toHaveLength(1);
  });

  it("choosing an item hands focus back to the button (final review I4)", async () => {
    const { button } = setup();
    await userEvent.click(button);
    await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(button).toHaveFocus();
  });

  it("radio items are reached by the arrows and End, and choosing one keeps the menu open (P90)", async () => {
    const onDark = vi.fn();
    render(
      <MemoryRouter>
        <Menu label="Menu" buttonLabel="Menu">
          <MenuItem onSelect={() => undefined}>Sign out</MenuItem>
          <MenuRadio checked onSelect={() => undefined}>Light</MenuRadio>
          <MenuRadio checked={false} onSelect={onDark}>Dark</MenuRadio>
        </Menu>
      </MemoryRouter>,
    );
    screen.getByRole("button", { name: "Menu" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveFocus();
    expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute("aria-checked", "true");
    await userEvent.keyboard("{End}");
    const dark = screen.getByRole("menuitemradio", { name: "Dark" });
    expect(dark).toHaveFocus();
    expect(dark).toHaveAttribute("aria-checked", "false");
    await userEvent.click(dark);
    expect(onDark).toHaveBeenCalledOnce();
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });
});
