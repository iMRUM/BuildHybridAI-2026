#!/usr/bin/env node
// WCAG 2.x contrast check (P39). Usage: node scripts/contrast-check.mjs pairs.json
// pairs.json: [{ "name": "...", "fg": "#rrggbb", "bg": "#rrggbb", "min": 4.5 }, ...]
// Prints one line per pair and exits 1 if any pair is below its minimum.
import { readFileSync } from "node:fs";

function rgb(hex) {
  let h = hex.replace("#", "");
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`not a hex colour: ${hex}`);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (hex) => { const [r, g, b] = rgb(hex).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function ratio(fg, bg) {
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

const file = process.argv[2];
if (!file) { console.error("usage: contrast-check.mjs pairs.json"); process.exit(2); }
let failed = 0;
for (const p of JSON.parse(readFileSync(file, "utf8"))) {
  const r = ratio(p.fg, p.bg);
  // Truncate (not round) to 2 places so 4.499 never prints as a passing 4.50.
  const shown = (Math.floor(r * 100) / 100).toFixed(2);
  const ok = r >= p.min;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${shown}:1 (min ${p.min}) ${p.name}  ${p.fg} on ${p.bg}`);
}
process.exit(failed ? 1 : 0);
