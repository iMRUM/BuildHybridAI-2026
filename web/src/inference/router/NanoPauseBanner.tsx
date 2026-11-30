import { useState } from "react";
import { CloudVisionConsent } from "./CloudVisionConsent";
import { downloadNano } from "./deviceModel";
import type { Router } from "./router";
import { useAvailability, useRouterStats } from "./useRouter";
import { useAuth } from "../../auth/AuthProvider";

/**
 * P14: every guest is in a demo household, whose clip cameras play bundled clips. P125: it must stay true when the
 * guest added their own camera too, so it no longer says "not your camera".
 */
export const DEMO_BANNER_LINE =
  "Without Gemini Nano the demo cameras aren't checked yet. Check them in the cloud to see the rules fire (capped daily).";

type Props = {
  router: Router;
  onDownload?: (onProgress: (pct: number) => void) => Promise<void>;
  /** The hub's status strip says what is paused itself (critique 2026-11-28); then only the actions show. */
  compact?: boolean;
};

/** Shown while on-device AI is not ready: visual checks are paused (or in cloud vision mode). */
export function NanoPauseBanner({ router, onDownload = downloadNano, compact = false }: Props) {
  const avail = useAvailability(router);
  const stats = useRouterStats(router);
  const [pct, setPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const guest = useAuth().user?.isAnonymous === true;
  if (avail === "available") return null;

  const download = async () => {
    setError(null);
    setPct(0);
    try {
      await onDownload(setPct);
      await router.refreshAvailability();
    } catch (e) {
      console.warn("Gemini Nano download failed", e);
      setError("Couldn't download Gemini Nano. Check the connection and try again.");
    } finally {
      setPct(null);
    }
  };

  return (
    <div role="status" className={compact ? "status-actions" : "banner"}>
      {!compact && (
        <p>
          {stats.state === "cloud-vision"
            ? "Gemini Nano isn't available on this hub, so cameras are checked in the cloud, at most 1 frame every 10 s."
            : "Gemini Nano isn't available on this hub, so cameras are not being checked."}
        </p>
      )}
      {/* P14: in the hub (compact) too, where a judge without Nano reads it. */}
      {guest && stats.state !== "cloud-vision" && <p>{DEMO_BANNER_LINE}</p>}
      {avail === "downloadable" && (
        <button type="button" onClick={download} disabled={pct !== null}>
          {pct === null ? "Download Gemini Nano" : `Downloading Gemini Nano… ${pct}%`}
        </button>
      )}
      {avail === "downloading" && !compact && <p className="muted">Gemini Nano is downloading.</p>}
      {error && <p className="error">{error}</p>}
      <CloudVisionConsent router={router} />
    </div>
  );
}
