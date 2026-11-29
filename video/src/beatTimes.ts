// Prints where each take mark lands in the final video (for video/review.md).
//   npx tsx src/beatTimes.ts take-03
import { readFileSync } from "node:fs";
import { join } from "node:path";

const take = process.argv[2] ?? "take-03";
const here = join(__dirname, "..");
const e = JSON.parse(readFileSync(join(here, "src", "edit.generated.json"), "utf8"));
const m = JSON.parse(readFileSync(join(here, "raw", take, "marks.json"), "utf8")) as Record<string, number>;
const fmt = (v: number) => `${Math.floor(v / 60)}:${(v % 60).toFixed(1).padStart(4, "0")}`;
for (const [k, t] of Object.entries(m)) {
  const s = e.shots.find((x: { source: { kind: string; inSec: number }; durSec: number }) => x.source.kind === "take" && x.source.inSec <= t && t <= x.source.inSec + x.durSec);
  console.log(k.padEnd(16), s ? fmt(s.fromSec + t - s.source.inSec) : "(not in the cut)");
}
console.log("beats", Object.fromEntries(Object.entries(e.beatStart as Record<string, number>).map(([k, v]) => [k, fmt(v)])));
