import { useEffect, useReducer, useState } from "react";
import { browserKV, capLimits, CloudCaps, cloudStop, type CloudStop, type GuestFrames } from "../../inference/router/cap";

/** How often the banner re-reads the cap and the kill switch on its own. */
export const CLOUD_STOP_RECHECK_MS = 30_000;

type Caps = { canCall(atMs: number): boolean; visionStop?(atMs: number): CloudStop | null; guestFrames?(atMs: number): GuestFrames | null };

/**
 * P125: a demo guest's frame budgets, in words, once one is spent (null while both have frames left).
 * The clip cameras share one budget; the guest's own camera has its own.
 */
function guestBudgetText(g: GuestFrames, ownCamera: boolean): string | null {
  const clipsOut = g.clips.used >= g.clips.limit;
  const ownOut = ownCamera && g.own.used >= g.own.limit;
  if (clipsOut && ownOut)
    return `All of today's demo cloud frames are used up (${g.clips.limit} for the clips, ${g.own.limit} for your camera). Cloud checks resume at midnight.`;
  if (clipsOut)
    return ownCamera
      ? `The demo clips have used today's ${g.clips.limit} cloud frames, so they're paused until midnight. Your camera is still checked.`
      : `The demo clips have used today's ${g.clips.limit} cloud frames. Cloud checks resume at midnight.`;
  if (ownOut)
    return `Your camera has used today's ${g.own.limit} cloud frames, so it's paused until midnight. The demo clips are still checked.`;
  return null;
}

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
  /** P125: the demo guest's own camera is on this hub, so its frame budget is named. */
  ownCamera?: boolean;
};

/** P58: one hub banner while cloud AI is stopped by the daily limit or paused by the owner. */
export function CloudStopBanner({ caps: given, now = Date.now, tick, deviceChecks = true, vision = false, ownCamera = false }: Props) {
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
  const guest = !stop && vision ? caps.guestFrames?.(at) : null;
  if (guest) {
    const text = guestBudgetText(guest, ownCamera);
    return text ? (
      <p role="status" className="banner warn">
        {text}
      </p>
    ) : null;
  }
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
