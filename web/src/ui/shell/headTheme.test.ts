// @vitest-environment node
// P43: the hub is dark from the first paint. An inline <head> script sets the theme before the CSS and
// React load, so a light-system laptop never flashes parchment on /hub (P40 deferred minor).
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const html = readFileSync(fileURLToPath(new URL("../../../index.html", import.meta.url)), "utf8");
const layout = readFileSync(fileURLToPath(new URL("./Layout.tsx", import.meta.url)), "utf8");
const head = html.slice(0, html.indexOf("</head>"));
const inline = head.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? "";

function run(pathname: string) {
  const root = { dataset: {} as Record<string, string>, style: {} as Record<string, string> };
  new Function("document", "location", inline)({ documentElement: root }, { pathname });
  return root;
}

describe("hub theme before first paint", () => {
  it("has an inline script before any stylesheet or font", () => {
    expect(inline).not.toBe("");
    expect(head.indexOf("<script>")).toBeLessThan(head.indexOf('rel="preload"'));
  });
  it.each(["/hub", "/hub/", "/hub/rules", "/signin", "/", "/join/a/b", "/demo/cameras"])("%s starts dark", (p) => {
    const root = run(p);
    expect(root.dataset.theme).toBe("dark");
    expect(root.style.colorScheme).toBe("dark");
  });
  it.each(["/alerts", "/alerts/h/e", "/hubby", "/node", "/household", "/joinx"])("%s is left to the system", (p) => {
    const root = run(p);
    expect(root.dataset.theme).toBeUndefined();
    expect(root.style.colorScheme).toBeUndefined();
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
