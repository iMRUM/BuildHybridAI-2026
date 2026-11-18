import { useState } from "react";
import { DAILY_CLOUD_FRAMES, VISION_INTERVAL_MS } from "./cap";
import type { Router } from "./router";
import { useRouterStats } from "./useRouter";

/** Explicit opt-in to capped cloud vision while on-device AI is unavailable (spec §5.3). */
export function CloudVisionConsent({ router }: { router: Router }) {
  const stats = useRouterStats(router);
  const [asking, setAsking] = useState(false);

  if (stats.state === "cloud-vision")
    return (
      <p className="consent-on">
        <span>Cloud vision is on</span>{" "}
        <button type="button" onClick={() => router.consent.revoke()}>
          Turn off
        </button>
      </p>
    );

  if (!asking)
    return (
      <button type="button" onClick={() => setAsking(true)}>
        Use cloud vision…
      </button>
    );

  return (
    <div role="dialog" aria-label="Cloud vision" className="card">
      <p>
        Frames from your cameras will be sent to Google's cloud model to check them, at most 1 frame every{" "}
        {VISION_INTERVAL_MS / 1000} seconds per camera and {DAILY_CLOUD_FRAMES} frames a day. Sound checks already use
        the cloud. You can turn this off at any time.
      </p>
      <button
        type="button"
        onClick={() => {
          router.consent.give();
          setAsking(false);
        }}
      >
        Allow cloud vision
      </button>{" "}
      <button type="button" onClick={() => setAsking(false)}>
        Not now
      </button>
    </div>
  );
}
