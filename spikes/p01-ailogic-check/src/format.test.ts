import { describe, expect, it } from "vitest";
import { formatResult } from "./format";

describe("formatResult", () => {
  it("shows model text on success", () => {
    expect(formatResult({ ok: true, text: "hi" })).toBe("OK: hi");
  });

  it("labels App Check failures", () => {
    const err = new Error("AI: Firebase App Check token is invalid (HTTP 403)");
    expect(formatResult({ ok: false, error: err })).toMatch(/^APP CHECK FAILED: /);
  });

  it("labels the replay-protection 403 as an App Check failure", () => {
    const err = new Error("To access this model, you must enforce Firebase App Check");
    expect(formatResult({ ok: false, error: err })).toMatch(/^APP CHECK FAILED: /);
  });

  it("labels the SDK's AppCheck fetch error (no space) as an App Check failure", () => {
    const err = new Error(
      "AI: Error fetching from https://x: AppCheck: Fetch server returned an HTTP error status. HTTP status: 403. (appCheck/fetch-status-error). (AI/error)",
    );
    expect(formatResult({ ok: false, error: err })).toMatch(/^APP CHECK FAILED: /);
  });

  it("shows other errors with their message", () => {
    expect(formatResult({ ok: false, error: new Error("quota exceeded") })).toBe(
      "ERROR: quota exceeded",
    );
  });

  it("stringifies non-Error values", () => {
    expect(formatResult({ ok: false, error: 42 })).toBe("ERROR: 42");
  });
});
