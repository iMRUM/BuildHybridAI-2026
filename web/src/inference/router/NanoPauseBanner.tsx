import { useState } from "react";
import { CloudVisionConsent } from "./CloudVisionConsent";
import { downloadNano } from "./deviceModel";
import type { Router } from "./router";
import { useAvailability, useRouterStats } from "./useRouter";

type Props = { router: Router; onDownload?: (onProgress: (pct: number) => void) => Promise<void> };

/** Shown while on-device AI is not ready: visual checks are paused (or in cloud vision mode). */
export function NanoPauseBanner({ router, onDownload = downloadNano }: Props) {
  const avail = useAvailability(router);
  const stats = useRouterStats(router);
  const [pct, setPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (avail === "available") return null;

  const download = async () => {
    setError(null);
    setPct(0);
    try {
      await onDownload(setPct);
      await router.refreshAvailability();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPct(null);
    }
  };

  return (
    <div role="status" className="banner">
      <p>
        {stats.state === "cloud-vision"
          ? "On-device AI isn't ready on this hub, so cameras are checked by the cloud model, under a cap."
          : "On-device AI isn't ready on this hub, so cameras are not being checked."}
      </p>
      {avail === "downloadable" && (
        <button type="button" onClick={download} disabled={pct !== null}>
          {pct === null ? "Download model" : `Downloading model… ${pct}%`}
        </button>
      )}
      {avail === "downloading" && <p className="muted">The on-device model is downloading.</p>}
      {error && <p className="error">{error}</p>}
      <CloudVisionConsent router={router} />
    </div>
  );
}
