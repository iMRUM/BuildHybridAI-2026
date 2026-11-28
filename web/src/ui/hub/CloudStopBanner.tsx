import { useEffect, useReducer, useState } from "react";
import { browserKV, capLimits, CloudCaps, cloudStop, type CloudStop } from "../../inference/router/cap";

/** How often the banner re-reads the cap and the kill switch on its own. */
export const CLOUD_STOP_RECHECK_MS = 30_000;

type Caps = { canCall(atMs: number): boolean; visionStop?(atMs: number): CloudStop | null };

type Props = {
  /** Defaults to this browser's daily cap. */
  caps?: Caps;
  now?: () => number;
  /** Anything that changes when the router logs a decision (HubScreen passes its recent list). */
  tick?: unknown;
  /** Whether on-device AI is checking the cameras; without it the banner never says checks keep running. */
  deviceChecks?: boolean;
  /** Cloud vision mode: the daily frame limit stops the cameras too. */
  vision?: boolean;
};

/** P58: one hub banner while cloud AI is stopped by the daily limit or paused by the owner. */
export function CloudStopBanner({ caps: given, now = Date.now, tick, deviceChecks = true, vision = false }: Props) {
  const [own] = useState(() => new CloudCaps(browserKV()));
  const caps = given ?? own;
  const [, recheck] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const id = setInterval(recheck, CLOUD_STOP_RECHECK_MS);
    return () => clearInterval(id);
  }, []);
  void tick; // a new tick re-renders, which re-reads the state below

  const at = now();
  const stop = cloudStop(caps, at);
  // In cloud vision mode the frame limit can be reached while calls remain.
  const framesOut = !stop && vision && caps.visionStop?.(at) === "limit";
  if (!stop && !framesOut) return null;
  let text: string;
  if (stop === "paused") {
    text = deviceChecks ? "Cloud AI is paused by the owner. Checks on this laptop keep running." : "Cloud AI is paused by the owner.";
  } else {
    const count = framesOut ? `${capLimits().dailyFrames} cloud frames` : `${capLimits().dailyCalls} cloud calls`;
    const resume = deviceChecks ? "Cloud checks resume at midnight; checks on this laptop keep running." : "Cloud checks resume at midnight.";
    text = `Daily cloud limit reached on this laptop (${count}). ${resume}`;
  }
  return (
    <p role="status" className="banner warn">
      {text}
    </p>
  );
}
