import { useEffect, useReducer, useState } from "react";
import { browserKV, capLimits, CloudCaps, cloudStop } from "../../inference/router/cap";

/** How often the banner re-reads the cap and the kill switch on its own. */
export const CLOUD_STOP_RECHECK_MS = 30_000;

type Props = {
  /** Defaults to this browser's daily cap. */
  caps?: { canCall(atMs: number): boolean };
  now?: () => number;
  /** Anything that changes when the router logs a decision (HubScreen passes its recent list). */
  tick?: unknown;
};

/** P58: one hub banner while cloud AI is stopped by the daily limit or paused by the owner. */
export function CloudStopBanner({ caps: given, now = Date.now, tick }: Props) {
  const [own] = useState(() => new CloudCaps(browserKV()));
  const caps = given ?? own;
  const [, recheck] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const id = setInterval(recheck, CLOUD_STOP_RECHECK_MS);
    return () => clearInterval(id);
  }, []);
  void tick; // a new tick re-renders, which re-reads the state below

  const stop = cloudStop(caps, now());
  if (!stop) return null;
  return (
    <p role="status" className="banner warn">
      {stop === "paused"
        ? "Cloud AI is paused by the owner. On-device checks keep running."
        : `Daily cloud limit reached on this laptop (${capLimits().dailyCalls} cloud calls). Cloud checks resume at midnight; on-device checks keep running.`}
    </p>
  );
}
