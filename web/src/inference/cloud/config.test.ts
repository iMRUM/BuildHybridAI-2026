import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MODEL, resolveCloudConfig } from "./config";
import { LATEST_PROMPT_VERSION } from "./prompts";

afterEach(() => vi.restoreAllMocks());

describe("resolveCloudConfig", () => {
  it("uses remote values when valid", () => {
    expect(resolveCloudConfig({ modelName: "gemini-3.8-flash", promptVersion: "1", fromRemote: true })).toEqual({
      modelName: "gemini-3.8-flash",
      promptVersion: 1,
      source: "remote",
    });
  });

  it("falls back to the default model for empty or blank names", () => {
    expect(resolveCloudConfig({ modelName: "", promptVersion: "1", fromRemote: true }).modelName).toBe(DEFAULT_MODEL);
    expect(resolveCloudConfig({ modelName: "  ", promptVersion: "1", fromRemote: true }).modelName).toBe(DEFAULT_MODEL);
    expect(resolveCloudConfig({ modelName: undefined, promptVersion: undefined, fromRemote: false }).modelName).toBe(
      DEFAULT_MODEL,
    );
  });

  it("falls back to the latest prompt version for bad or unknown values", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const pv of ["abc", "", "1.5", "999", undefined])
      expect(resolveCloudConfig({ modelName: "m", promptVersion: pv, fromRemote: true }).promptVersion).toBe(
        LATEST_PROMPT_VERSION,
      );
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("999"));
  });

  it("reports the default source when nothing came from Remote Config", () => {
    expect(resolveCloudConfig({ modelName: "m", promptVersion: "1", fromRemote: false }).source).toBe("default");
  });
});
