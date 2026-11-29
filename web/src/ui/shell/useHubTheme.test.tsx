import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter } from "react-router";
import { isAlwaysDark, useHubTheme } from "./useHubTheme";

function Probe() {
  useHubTheme();
  return <Link to="/node">leave</Link>;
}

const html = () => document.documentElement;
const themeColor = () => document.querySelector('meta[name="theme-color"]')?.getAttribute("content");

describe("useHubTheme: the hub is always dark", () => {
  beforeEach(() => {
    html().removeAttribute("data-theme");
    html().style.colorScheme = "";
    document.head.innerHTML = '<meta name="theme-color" content="#f6ecd9">';
  });

  it("forces dark on <html> while on /hub", () => {
    render(<MemoryRouter initialEntries={["/hub"]}><Probe /></MemoryRouter>);
    expect(html().dataset.theme).toBe("dark");
    expect(html().style.colorScheme).toBe("dark");
    expect(themeColor()).toBe("#1b1510");
  });

  it("restores the system theme on leaving /hub", async () => {
    render(<MemoryRouter initialEntries={["/hub"]}><Probe /></MemoryRouter>);
    await userEvent.click(screen.getByText("leave"));
    expect(html().dataset.theme).toBeUndefined();
    expect(html().style.colorScheme).toBe("");
    expect(themeColor()).toBe("#f6ecd9");
  });

  it("leaves other routes to the system", () => {
    render(<MemoryRouter initialEntries={["/alerts"]}><Probe /></MemoryRouter>);
    expect(html().dataset.theme).toBeUndefined();
    expect(themeColor()).toBe("#f6ecd9");
  });

  it("darkens every per-scheme theme-color meta and restores each", async () => {
    document.head.innerHTML =
      '<meta name="theme-color" content="#f6ecd9" media="(prefers-color-scheme: light)">' +
      '<meta name="theme-color" content="#241c15" media="(prefers-color-scheme: dark)">';
    const colors = () => [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute("content"));
    render(<MemoryRouter initialEntries={["/hub"]}><Probe /></MemoryRouter>);
    expect(colors()).toEqual(["#1b1510", "#1b1510"]);
    await userEvent.click(screen.getByText("leave"));
    expect(colors()).toEqual(["#f6ecd9", "#241c15"]);
  });

  it("does not treat /hubbub as the hub", () => {
    render(<MemoryRouter initialEntries={["/hubbub"]}><Probe /></MemoryRouter>);
    expect(html().dataset.theme).toBeUndefined();
  });
});

describe("isAlwaysDark (P78)", () => {
  it("keeps sign-in, the mode picker and join dark", () => {
    for (const p of ["/hub", "/hub/x", "/signin", "/", "/join/h1/i1", "/demo/cameras"]) expect(isAlwaysDark(p), p).toBe(true);
    for (const p of ["/alerts", "/alerts/h/e", "/node", "/household", "/hubby"]) expect(isAlwaysDark(p), p).toBe(false);
  });
});
