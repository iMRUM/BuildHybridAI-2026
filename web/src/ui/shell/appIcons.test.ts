// @vitest-environment node
// P128: the app icon set comes from assets/generated/P128/appIcon.png (tools/icons/make_icons.py).
// Pixel checks (maskable safe zone, no square frame) live in `make_icons.py --check`.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const pub = (p: string) => fileURLToPath(new URL(`../../../public${p}`, import.meta.url));
const html = readFileSync(fileURLToPath(new URL("../../../index.html", import.meta.url)), "utf8");
const head = html.slice(0, html.indexOf("</head>"));
const manifest = JSON.parse(readFileSync(pub("/manifest.webmanifest"), "utf8")) as {
  icons: { src: string; sizes: string; type: string; purpose?: string }[];
};

function pngSize(path: string) {
  const b = readFileSync(path);
  expect(b.subarray(1, 4).toString("latin1")).toBe("PNG");
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

describe("app icons (P128)", () => {
  it("every manifest icon exists at its declared size", () => {
    for (const icon of manifest.icons) {
      expect(existsSync(pub(icon.src)), icon.src).toBe(true);
      const [w, h] = icon.sizes.split("x").map(Number);
      expect(pngSize(pub(icon.src)), icon.src).toEqual({ w, h });
    }
  });
  it("the maskable entry is its own file", () => {
    const maskable = manifest.icons.filter((i) => i.purpose === "maskable");
    expect(maskable.map((i) => i.src)).toEqual(["/icons/icon-512-maskable.png"]);
  });
  it("apple-touch icon is the 180 px file", () => {
    expect(head).toContain('rel="apple-touch-icon" href="/icons/apple-touch-icon.png"');
    expect(pngSize(pub("/icons/apple-touch-icon.png"))).toEqual({ w: 180, h: 180 });
  });
  it("favicon.svg is the phone-and-arcs mark in light and dark amber", () => {
    const svg = readFileSync(pub("/favicon.svg"), "utf8");
    expect(svg).toMatch(/<svg[^>]*data-icon="phone-arcs"/);
    expect(svg).toContain("#a85b0c");
    expect(svg).toMatch(/prefers-color-scheme: dark\)\s*\{[^}]*#f2a54a/);
  });
  it("favicon-32.png is 32×32", () => {
    expect(pngSize(pub("/favicon-32.png"))).toEqual({ w: 32, h: 32 });
  });
});
