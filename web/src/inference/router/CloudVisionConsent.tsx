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
      <button type="button" onClick={() => router.consent.revoke()}>
        Stop cloud checks
      </button>
    );

  if (!asking)
    return (
      <button type="button" onClick={() => setAsking(true)}>
        Check cameras in the cloud…
      </button>
    );

  return (
    <div role="dialog" aria-label="Check cameras in the cloud" className="card consent-card">
      <p>
        Without Gemini Nano, pictures from your cameras go to Gemini in Google's cloud to be checked: at most 1 frame every{" "}
        {VISION_INTERVAL_MS / 1000} seconds per camera and {DAILY_CLOUD_FRAMES} frames a day. Sounds are already checked in
        the cloud. You can stop this at any time.
      </p>
      <button
        type="button"
        onClick={() => {
          router.consent.give();
          setAsking(false);
        }}
      >
        Allow cloud checks
      </button>{" "}
      <button type="button" onClick={() => setAsking(false)}>
        Not now
      </button>
    </div>
  );
}
