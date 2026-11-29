// Launches a filming profile in installed Chrome under Playwright (P19).
import { chromium, type BrowserContext } from "playwright";
import { join } from "node:path";
import { stampScript } from "./stamp";

export const HOSTED = process.env.HG_URL ?? "https://hearthguard-2026.web.app";
export type Role = "hub" | "main" | "backup";

export const VIEWPORT: Record<Role, { width: number; height: number }> = {
  hub: { width: 1920, height: 1080 },
  main: { width: 412, height: 915 },
  backup: { width: 412, height: 915 },
};

export function profileDir(role: Role): string {
  return join(__dirname, "..", ".profiles", role);
}

export type LaunchOpts = { recordDir?: string; env?: Record<string, string>; position?: { x: number; y: number }; extraArgs?: string[]; stampBase?: number };

export async function launch(role: Role, opts: LaunchOpts = {}): Promise<BrowserContext> {
  const vp = VIEWPORT[role];
  const pos = opts.position ?? { x: 0, y: 0 };
  const ctx = await chromium.launchPersistentContext(profileDir(role), {
    channel: "chrome",
    headless: false,
    viewport: vp,
    deviceScaleFactor: 1,
    ignoreDefaultArgs: ["--enable-automation"],
    args: [
      "--autoplay-policy=no-user-gesture-required",
      "--use-fake-ui-for-media-stream",
      `--window-position=${pos.x},${pos.y}`,
      `--window-size=${vp.width},${vp.height + 140}`,
      // Windows overlap on one screen: keep occluded ones rendering at full rate.
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
      "--disable-background-timer-throttling",
      ...(opts.extraArgs ?? []),
    ],
    env: { ...process.env, ...(opts.env ?? {}) } as Record<string, string>,
    permissions: ["notifications", "microphone", "camera", "clipboard-read", "clipboard-write"],
    recordVideo: opts.recordDir ? { dir: opts.recordDir, size: vp } : undefined,
  });
  if (opts.stampBase !== undefined) await ctx.addInitScript(stampScript(opts.stampBase));
  return ctx;
}
