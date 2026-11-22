import { afterEach, describe, expect, it, vi } from "vitest";
import type { FirebaseApp } from "firebase/app";

const rc = { settings: { minimumFetchIntervalMillis: 0, fetchTimeoutMillis: 60_000 }, defaultConfig: { builtin_prompts: "{}" } as Record<string, string> };
const mocks = vi.hoisted(() => ({
  getRemoteConfig: vi.fn(),
  fetchAndActivate: vi.fn(),
  getValue: vi.fn(),
}));
vi.mock("firebase/remote-config", () => mocks);

import { DEFAULT_MODEL, loadCloudConfig } from "./config";
import { LATEST_PROMPT_VERSION } from "./prompts";
import { capLimits, DEFAULT_CAP_LIMITS, setCapLimits } from "../router/cap";

const app = {} as FirebaseApp;
const value = (v: string, source = "default") => ({ asString: () => v, getSource: () => source });

afterEach(() => vi.restoreAllMocks());

describe("loadCloudConfig", () => {
  it("falls back to defaults when the fetch fails, with a short fetch timeout and merged defaults", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.getRemoteConfig.mockReturnValue(rc);
    mocks.fetchAndActivate.mockRejectedValue(new Error("offline"));
    mocks.getValue.mockImplementation((_rc: unknown, key: string) =>
      value(key === "cloud_model_name" ? DEFAULT_MODEL : String(LATEST_PROMPT_VERSION)),
    );
    const c = await loadCloudConfig(app);
    expect(c).toEqual({ modelName: DEFAULT_MODEL, promptVersion: LATEST_PROMPT_VERSION, source: "default" });
    expect(rc.settings.fetchTimeoutMillis).toBe(5000);
    expect(rc.defaultConfig.builtin_prompts).toBe("{}");
    expect(rc.defaultConfig.cloud_model_name).toBe(DEFAULT_MODEL);
  });

  it("applies the cap limits and kill switch from Remote Config (P50)", async () => {
    mocks.getRemoteConfig.mockReturnValue(rc);
    mocks.fetchAndActivate.mockResolvedValue(true);
    const remote: Record<string, string> = { cloud_daily_calls: "40", cloud_daily_frames: "25", cloud_enabled: "false" };
    mocks.getValue.mockImplementation((_rc: unknown, key: string) => value(remote[key] ?? "", "remote"));
    await loadCloudConfig(app);
    expect(capLimits()).toEqual({ dailyCalls: 40, dailyFrames: 25, enabled: false });
    expect(rc.defaultConfig.cloud_daily_calls).toBe("500");
    expect(rc.defaultConfig.cloud_enabled).toBe("true");
    setCapLimits(DEFAULT_CAP_LIMITS);
  });

  it("falls back to defaults when Remote Config cannot start", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.getRemoteConfig.mockImplementation(() => {
      throw new Error("unsupported");
    });
    expect(await loadCloudConfig(app)).toEqual({ modelName: DEFAULT_MODEL, promptVersion: LATEST_PROMPT_VERSION, source: "default" });
  });
});
