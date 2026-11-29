// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { aiOptions } from "./ai";

const SRC = resolve(__dirname, "..");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return files(p);
    return /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });

describe("AI Logic App Check tokens (hosted fail-open fix)", () => {
  it("uses the standard App Check token, not a limited-use one per call", () => {
    // A limited-use token is a reCAPTCHA exchange per call; a burst got a 403 and App Check then blocked
    // every call from the page for 24 h (appCheck/throttled). Replay protection is off in the console.
    expect(aiOptions().useLimitedUseAppCheckTokens).toBe(false);
  });

  it("every getAI goes through appAI, so no caller asks for limited-use tokens again", () => {
    const offenders = files(SRC).filter((f) => !f.endsWith(join("firebase", "ai.ts")) && /\bgetAI\(/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
