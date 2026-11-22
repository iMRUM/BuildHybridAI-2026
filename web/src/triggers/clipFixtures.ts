// Test-only: decode harness clips to 16 kHz mono f32 with ffmpeg, cached in web/.cache/clips.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(here, "../../..");
const CACHE = resolve(here, "../../.cache/clips");

export const hasFfmpeg = (() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

/** Repo-relative path → 16 kHz mono samples, or null without ffmpeg. */
export function decodeClip(path: string): Float32Array | null {
  if (!hasFfmpeg) return null;
  mkdirSync(CACHE, { recursive: true });
  const cached = resolve(CACHE, basename(path) + ".f32");
  if (!existsSync(cached)) {
    const raw = execFileSync("ffmpeg", ["-v", "error", "-i", resolve(REPO, path), "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], {
      maxBuffer: 256 * 1024 * 1024,
    });
    writeFileSync(cached, raw);
  }
  const b = readFileSync(cached);
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}
