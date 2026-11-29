// @vitest-environment node
// P43, P90: the saved theme applies from the first paint. An inline <head> script sets it before the CSS and
// React load, so no route ever flashes the other theme.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { THEME_KEY } from "./theme";

const html = readFileSync(fileURLToPath(new URL("../../../index.html", import.meta.url)), "utf8");
const layout = readFileSync(fileURLToPath(new URL("./Layout.tsx", import.meta.url)), "utf8");
const head = html.slice(0, html.indexOf("</head>"));
const inline = head.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? "";

type Store = { getItem: (k: string) => string | null };
function run(pathname: string, store: Store) {
  const root = { dataset: {} as Record<string, string>, style: {} as Record<string, string> };
  new Function("document", "location", "localStorage", inline)({ documentElement: root }, { pathname }, store);
  return root;
}
const saved = (v: string | null): Store => ({ getItem: (k) => (k === THEME_KEY ? v : null) });
const ROUTES = ["/", "/hub", "/hub/rules", "/signin", "/alerts", "/node", "/household", "/join/a/b", "/demo/cameras"];

describe("theme before first paint (P90)", () => {
  it("has an inline script before any stylesheet or font", () => {
    expect(inline).not.toBe("");
    expect(head.indexOf("<script>")).toBeLessThan(head.indexOf('rel="preload"'));
  });
  it("reads the key theme.ts saves", () => {
    expect(inline).toContain(JSON.stringify(THEME_KEY));
  });
  it.each(ROUTES)("%s: a saved light or dark applies", (p) => {
    for (const t of ["light", "dark"]) {
      const root = run(p, saved(t));
      expect(root.dataset.theme).toBe(t);
      expect(root.style.colorScheme).toBe(t);
    }
  });
  it.each(ROUTES)("%s: nothing saved, a bad value or blocked storage follows the system", (p) => {
    const blocked: Store = {
      getItem: () => {
        throw new Error("blocked");
      },
    };
    for (const store of [saved(null), saved("bogus"), blocked]) {
      const root = run(p, store);
      expect(root.dataset.theme).toBeUndefined();
      expect(root.style.colorScheme).toBeUndefined();
    }
  });
});

describe("shell details (P40 minors)", () => {
  it("links a PNG favicon after the SVG one", () => {
    const svg = head.indexOf('href="/favicon.svg"');
    const png = head.indexOf('href="/favicon-32.png"');
    expect(svg).toBeGreaterThan(-1);
    expect(png).toBeGreaterThan(svg);
    expect(existsSync(fileURLToPath(new URL("../../../public/favicon-32.png", import.meta.url)))).toBe(true);
  });
  it("the skip link target can take focus", () => {
    expect(layout).toMatch(/<main id="main" tabIndex=\{-1\}/);
  });
});
