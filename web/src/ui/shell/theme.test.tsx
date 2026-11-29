import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { THEME_COLORS, THEME_KEY, applyThemeChoice, readThemeChoice, saveThemeChoice, startTheme, useThemeChoice } from "./theme";

const html = () => document.documentElement;
const metas = () => [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute("content"));

beforeEach(() => {
  localStorage.clear();
  html().removeAttribute("data-theme");
  html().removeAttribute("data-fullscreen");
  html().style.colorScheme = "";
  document.head.innerHTML =
    '<meta name="theme-color" content="#f6ecd9" media="(prefers-color-scheme: light)">' +
    '<meta name="theme-color" content="#1b1510" media="(prefers-color-scheme: dark)">';
});
afterEach(() => vi.restoreAllMocks());

describe("readThemeChoice", () => {
  it("is system when nothing is saved", () => {
    expect(readThemeChoice()).toBe("system");
  });
  it("is system for an unknown value", () => {
    localStorage.setItem(THEME_KEY, "bogus");
    expect(readThemeChoice()).toBe("system");
  });
  it("is system when storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readThemeChoice()).toBe("system");
  });
  it.each(["system", "light", "dark"] as const)("reads a saved %s", (c) => {
    saveThemeChoice(c);
    expect(readThemeChoice()).toBe(c);
  });
});

describe("saveThemeChoice", () => {
  it("swallows a storage that throws", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => saveThemeChoice("dark")).not.toThrow();
  });
});

describe("applyThemeChoice", () => {
  it("forces light", () => {
    applyThemeChoice("light");
    expect(html().dataset.theme).toBe("light");
    expect(html().style.colorScheme).toBe("light");
    expect(metas()).toEqual([THEME_COLORS.light, THEME_COLORS.light]);
  });
  it("forces dark", () => {
    applyThemeChoice("dark");
    expect(html().dataset.theme).toBe("dark");
    expect(html().style.colorScheme).toBe("dark");
    expect(metas()).toEqual(["#1b1510", "#1b1510"]);
  });
  it("system after light removes the attribute and restores each scheme's colour", () => {
    applyThemeChoice("light");
    applyThemeChoice("system");
    expect(html().dataset.theme).toBeUndefined();
    expect(html().style.colorScheme).toBe("");
    expect(metas()).toEqual([THEME_COLORS.light, "#1b1510"]);
  });
  it("leaves the live camera dark, browser bar included", () => {
    html().dataset.fullscreen = "node";
    html().dataset.theme = "dark";
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.setAttribute("content", "#1b1510");
    applyThemeChoice("light");
    expect(html().dataset.theme).toBe("dark");
    expect(metas()).toEqual(["#1b1510", "#1b1510"]);
  });
});

describe("startTheme (final review I1)", () => {
  it("colours the browser bar for a saved Dark on load", () => {
    saveThemeChoice("dark");
    startTheme();
    expect(metas()).toEqual(["#1b1510", "#1b1510"]);
    expect(html().dataset.theme).toBe("dark");
  });
  it("main.tsx calls it before rendering", () => {
    const main = readFileSync(resolve(__dirname, "../../main.tsx"), "utf8");
    expect(main).toMatch(/startTheme\(\)/);
    expect(main.indexOf("startTheme()")).toBeLessThan(main.indexOf(".render("));
  });
});

function Probe() {
  const [choice, setChoice] = useThemeChoice();
  return (
    <>
      <output>{choice}</output>
      <button onClick={() => setChoice("light")}>light</button>
    </>
  );
}

describe("useThemeChoice", () => {
  it("starts from the saved choice", () => {
    saveThemeChoice("dark");
    render(<Probe />);
    expect(screen.getByRole("status").textContent).toBe("dark");
  });
  it("saves and applies a new choice", async () => {
    render(<Probe />);
    expect(screen.getByRole("status").textContent).toBe("system");
    await userEvent.click(screen.getByText("light"));
    expect(screen.getByRole("status").textContent).toBe("light");
    expect(readThemeChoice()).toBe("light");
    expect(html().dataset.theme).toBe("light");
  });
  it("follows a choice made in another tab", () => {
    render(<Probe />);
    act(() => {
      localStorage.setItem(THEME_KEY, "dark");
      window.dispatchEvent(new StorageEvent("storage", { key: THEME_KEY, newValue: "dark" }));
    });
    expect(screen.getByRole("status").textContent).toBe("dark");
    expect(html().dataset.theme).toBe("dark");
  });
});
