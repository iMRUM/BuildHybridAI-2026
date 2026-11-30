// Decodes the time stamp strip from a recorded page video (P19). Samples at 10 fps.
import { execSync } from "node:child_process";
import { BITS, CELL, decodeRow } from "./stamp";

/** [videoSec, msSinceBase | null] for every sampled frame. `height` is the page viewport height. */
export function decodeVideo(file: string, width: number, height: number, fps = 10): [number, number | null][] {
  const w = BITS * CELL;
  const y = height - CELL + Math.floor(CELL / 2);
  const buf = execSync(`ffmpeg -loglevel error -i "${file}" -vf "fps=${fps},scale=${width}:${height}:flags=neighbor,crop=${w}:1:0:${y},format=gray" -f rawvideo -`, { maxBuffer: 1 << 30 });
  const out: [number, number | null][] = [];
  for (let i = 0; i * w < buf.length; i++) out.push([i / fps, decodeRow(buf.subarray(i * w, (i + 1) * w))]);
  return out;
}

if (require.main === module) {
  const s = decodeVideo(process.argv[2], Number(process.argv[3] ?? 1920), Number(process.argv[4] ?? 1080));
  const ok = s.filter(([, v]) => v !== null);
  console.log(`decoded ${ok.length}/${s.length}`, ok.slice(0, 3), ok.slice(-3));
}
