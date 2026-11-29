// @vitest-environment node
// P90: both themes pass docs/design/contrast-pairs.json (WCAG AA), every dark pair has a light twin, and
// the pairs use the colours styles.css really defines, so the file cannot drift from the tokens.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

type Pair = { name: string; fg: string; bg: string; min: number };
const pairs = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../../../docs/design/contrast-pairs.json", import.meta.url)), "utf8"),
) as Pair[];
const css = readFileSync(fileURLToPath(new URL("../../styles.css", import.meta.url)), "utf8");

// Same WCAG 2.x maths as scripts/contrast-check.mjs.
function lum(hex: string): number {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function ratio(fg: string, bg: string): number {
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

const block = (start: number) => css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
const hexes = (s: string) => new Set([...s.matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => m[0].toLowerCase()));
// Plus white: the browser's tab strip behind the favicon, not a page colour.
const lightValues = new Set([...hexes(block(css.indexOf(":root {"))), "#ffffff"]);
const darkValues = hexes(block(css.indexOf(':root[data-theme="dark"]')));
// "P40 light: fg on card" is a light pair; a name with neither "light:" nor "dark:" holds in both themes
// (meaning colours, the forced-dark live camera), so it is only checked against its minimum.
const theme = (p: Pair) => (/\blight:/.test(p.name) ? "light" : /\bdark:/.test(p.name) ? "dark" : "both");
const suffix = (p: Pair) => p.name.replace(/\b(light|dark):/, "THEME:");

describe("contrast pairs (P90)", () => {
  it.each(pairs.map((p) => [p.name, p] as const))("%s meets its minimum", (_, p) => {
    expect(ratio(p.fg, p.bg)).toBeGreaterThanOrEqual(p.min);
  });

  it("every dark pair has a light twin", () => {
    const light = new Set(pairs.filter((p) => theme(p) === "light").map(suffix));
    expect(pairs.filter((p) => theme(p) === "dark" && !light.has(suffix(p))).map((p) => p.name)).toEqual([]);
  });

  it("each pair uses its theme's colours from styles.css", () => {
    const stray = pairs.filter((p) => {
      if (theme(p) === "both") return false;
      const values = theme(p) === "light" ? lightValues : darkValues;
      return ![p.fg, p.bg].every((c) => values.has(c.toLowerCase()));
    });
    expect(stray.map((p) => `${p.name}: ${p.fg} on ${p.bg}`)).toEqual([]);
  });
});
