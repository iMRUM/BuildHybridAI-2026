import { afterEach, describe, expect, it, vi } from "vitest";
import type { FirebaseApp } from "firebase/app";

const rc = { settings: { minimumFetchIntervalMillis: 0, fetchTimeoutMillis: 60_000 }, defaultConfig: { builtin_prompts: "{}" } as Record<string, string> };
const mocks = vi.hoisted(() => ({
  getRemoteConfig: vi.fn(),
  fetchAndActivate: vi.fn(),
  getValue: vi.fn(),
}));
vi.mock("firebase/remote-config", () => mocks);

import { DEFAULT_MODEL, loadCloudConfig, stopCapWatch } from "./config";
import { LATEST_PROMPT_VERSION } from "./prompts";
import { capLimits, DEFAULT_CAP_LIMITS, setCapLimits } from "../router/cap";

const app = {} as FirebaseApp;
const value = (v: string, source = "default") => ({ asString: () => v, getSource: () => source });

afterEach(() => {
  stopCapWatch();
  vi.restoreAllMocks();
});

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
    const remote: Record<string, string> = {
      cloud_daily_calls: "40",
      cloud_daily_frames: "25",
      cloud_enabled: "false",
      cloud_guest_clip_frames: "6",
      cloud_guest_own_frames: "4",
    };
    mocks.getValue.mockImplementation((_rc: unknown, key: string) => value(remote[key] ?? "", "remote"));
    await loadCloudConfig(app);
    expect(capLimits()).toEqual({ dailyCalls: 40, dailyFrames: 25, enabled: false, guestClipFrames: 6, guestOwnFrames: 4 });
    expect(rc.defaultConfig.cloud_daily_calls).toBe("500");
    expect(rc.defaultConfig.cloud_enabled).toBe("true");
    // P125: the guest budgets default to 10 each.
    expect(rc.defaultConfig.cloud_guest_clip_frames).toBe("10");
    expect(rc.defaultConfig.cloud_guest_own_frames).toBe("10");
    setCapLimits(DEFAULT_CAP_LIMITS);
  });

  it("re-reads the cap limits every 15 minutes so the kill switch reaches open tabs (P50)", async () => {
    vi.useFakeTimers();
    try {
      mocks.getRemoteConfig.mockReturnValue(rc);
      mocks.fetchAndActivate.mockResolvedValue(true);
      const remote: Record<string, string> = { cloud_daily_calls: "800", cloud_daily_frames: "300", cloud_enabled: "true" };
      mocks.getValue.mockImplementation((_rc: unknown, key: string) => value(remote[key] ?? "", "remote"));
      await loadCloudConfig(app);
      await loadCloudConfig(app); // a second caller must not start a second watcher
      expect(capLimits().enabled).toBe(true);
      remote.cloud_enabled = "false";
      const fetches = mocks.fetchAndActivate.mock.calls.length;
      await vi.advanceTimersByTimeAsync(15 * 60_000);
      expect(capLimits().enabled).toBe(false);
      expect(mocks.fetchAndActivate.mock.calls.length).toBe(fetches + 1);
      expect(rc.settings.minimumFetchIntervalMillis).toBeLessThanOrEqual(15 * 60_000);
    } finally {
      stopCapWatch();
      setCapLimits(DEFAULT_CAP_LIMITS);
      vi.useRealTimers();
    }
  });

  it("falls back to defaults when Remote Config cannot start", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.getRemoteConfig.mockImplementation(() => {
      throw new Error("unsupported");
    });
    expect(await loadCloudConfig(app)).toEqual({ modelName: DEFAULT_MODEL, promptVersion: LATEST_PROMPT_VERSION, source: "default" });
  });
});
