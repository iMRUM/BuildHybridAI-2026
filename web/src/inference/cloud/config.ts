// Cloud model name and prompt version from Remote Config, with safe fallbacks.
import type { FirebaseApp } from "firebase/app";
import { fetchAndActivate, getRemoteConfig, getValue } from "firebase/remote-config";
import { DEFAULT_CAP_LIMITS, setCapLimits, type CapLimits } from "../router/cap";
import { CLOUD_PROMPTS, LATEST_PROMPT_VERSION } from "./prompts";

export type CloudConfig = { modelName: string; promptVersion: number; source: "remote" | "default" };

/** Spec §5.3 default and the cheapest Flash-class model. */
export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const MODEL_KEY = "cloud_model_name";
const PROMPT_KEY = "cloud_prompt_version";

export function resolveCloudConfig(raw: {
  modelName: string | undefined;
  promptVersion: string | undefined;
  fromRemote: boolean;
}): CloudConfig {
  const modelName = raw.modelName?.trim() || DEFAULT_MODEL;
  let promptVersion = LATEST_PROMPT_VERSION;
  const pv = raw.promptVersion?.trim() ?? "";
  if (/^\d+$/.test(pv) && CLOUD_PROMPTS[Number(pv)]) promptVersion = Number(pv);
  else if (pv !== "") console.warn(`Unknown ${PROMPT_KEY} "${pv}"; using ${LATEST_PROMPT_VERSION}`);
  return { modelName, promptVersion, source: raw.fromRemote ? "remote" : "default" };
}

const CALLS_KEY = "cloud_daily_calls";
const FRAMES_KEY = "cloud_daily_frames";
const ENABLED_KEY = "cloud_enabled";
const GUEST_CLIP_KEY = "cloud_guest_clip_frames";
const GUEST_OWN_KEY = "cloud_guest_own_frames";

function positiveInt(v: string | undefined, fallback: number): number {
  const s = v?.trim() ?? "";
  return /^\d+$/.test(s) && Number(s) > 0 ? Number(s) : fallback;
}

/** P50: only a positive whole number counts as a limit; only "false" turns the cloud off. */
export function resolveCapLimits(raw: { calls?: string; frames?: string; enabled?: string; guestClip?: string; guestOwn?: string }): CapLimits {
  return {
    dailyCalls: positiveInt(raw.calls, DEFAULT_CAP_LIMITS.dailyCalls),
    dailyFrames: positiveInt(raw.frames, DEFAULT_CAP_LIMITS.dailyFrames),
    enabled: raw.enabled?.trim() !== "false",
    // P125: a demo guest's daily cloud-vision frames.
    guestClipFrames: positiveInt(raw.guestClip, DEFAULT_CAP_LIMITS.guestClipFrames),
    guestOwnFrames: positiveInt(raw.guestOwn, DEFAULT_CAP_LIMITS.guestOwnFrames),
  };
}

/** How often an open tab re-reads the cap limits and kill switch (P50). */
export const CAP_WATCH_MS = 15 * 60_000;
let capWatch: ReturnType<typeof setInterval> | undefined;

type RC = ReturnType<typeof getRemoteConfig>;

function applyCapLimits(rc: RC): void {
  setCapLimits(
    resolveCapLimits({
      calls: getValue(rc, CALLS_KEY).asString(),
      frames: getValue(rc, FRAMES_KEY).asString(),
      enabled: getValue(rc, ENABLED_KEY).asString(),
      guestClip: getValue(rc, GUEST_CLIP_KEY).asString(),
      guestOwn: getValue(rc, GUEST_OWN_KEY).asString(),
    }),
  );
}

async function refreshCapLimits(rc: RC): Promise<void> {
  try {
    await fetchAndActivate(rc);
    applyCapLimits(rc);
  } catch (err) {
    console.warn("Remote Config refresh failed; keeping the current cloud limits", err);
  }
}

/** Stops the refresh (tests). */
export function stopCapWatch(): void {
  if (capWatch !== undefined) clearInterval(capWatch);
  capWatch = undefined;
}

/**
 * Fetches once; a failed fetch (offline, blocked) falls back to defaults without throwing.
 * Also starts one refresh per tab that re-applies the cap limits every CAP_WATCH_MS.
 */
export async function loadCloudConfig(app: FirebaseApp): Promise<CloudConfig> {
  try {
    const rc = getRemoteConfig(app);
    rc.settings.minimumFetchIntervalMillis = import.meta.env.DEV ? 60_000 : CAP_WATCH_MS;
    // A stalled network must not hold up the hub for the SDK's 60 s default.
    rc.settings.fetchTimeoutMillis = 5_000;
    // Merge: other modules (e.g. P08's builtin_prompts) set their own defaults.
    rc.defaultConfig = {
      ...rc.defaultConfig,
      [MODEL_KEY]: DEFAULT_MODEL,
      [PROMPT_KEY]: String(LATEST_PROMPT_VERSION),
      [CALLS_KEY]: String(DEFAULT_CAP_LIMITS.dailyCalls),
      [FRAMES_KEY]: String(DEFAULT_CAP_LIMITS.dailyFrames),
      [ENABLED_KEY]: String(DEFAULT_CAP_LIMITS.enabled),
      [GUEST_CLIP_KEY]: String(DEFAULT_CAP_LIMITS.guestClipFrames),
      [GUEST_OWN_KEY]: String(DEFAULT_CAP_LIMITS.guestOwnFrames),
    };
    try {
      await fetchAndActivate(rc);
    } catch (err) {
      console.warn("Remote Config fetch failed; using defaults", err);
    }
    applyCapLimits(rc);
    // An open tab (a forgotten demo) must hear the kill switch without a reload.
    capWatch ??= setInterval(() => void refreshCapLimits(rc), CAP_WATCH_MS);
    const model = getValue(rc, MODEL_KEY);
    const prompt = getValue(rc, PROMPT_KEY);
    return resolveCloudConfig({
      modelName: model.asString(),
      promptVersion: prompt.asString(),
      fromRemote: model.getSource() === "remote" || prompt.getSource() === "remote",
    });
  } catch (err) {
    console.warn("Remote Config unavailable; using defaults", err);
    return resolveCloudConfig({ modelName: undefined, promptVersion: undefined, fromRemote: false });
  }
}
