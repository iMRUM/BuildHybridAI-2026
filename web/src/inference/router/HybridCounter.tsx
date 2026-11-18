import type { Router } from "./router";
import { counterText, type Latency } from "./stats";
import { useRouterStats } from "./useRouter";

const sec = (ms: number | null) => (ms === null ? "–" : `${(ms / 1000).toFixed(1)} s`);
const lat = (label: string, l: Latency) => `${label} median ${sec(l.median)}, p95 ${sec(l.p95)}`;

/** "312 on-device checks · 4 cloud confirmations · 0 frames uploaded without cause" (spec §5.3). */
export function HybridCounter({ router }: { router: Router }) {
  const s = useRouterStats(router);
  return (
    <div className="hybrid-counter">
      <p>
        <strong>{counterText(s)}</strong>
      </p>
      <p className="muted">
        {lat("On-device", s.device.latency)} · {lat("Cloud", s.cloud.latency)} · {s.cloud.dismissed} false alarms avoided
      </p>
    </div>
  );
}
