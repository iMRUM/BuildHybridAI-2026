import type { ReactNode } from "react";
import type { Rule } from "../../rules/model";
import { HybridPanel } from "./HybridPanel";
import type { HubStatus } from "./hubState";
import type { HubRouterSnapshot } from "./routerPort";
import { SevMark } from "./SourceTile";

/**
 * The hub's first line (critique 2026-11-28, brief §6): one sentence saying whether the home is OK
 * and what is watching it, the path of light beside it, and the hub's notices under it, most
 * serious first. It replaces the stack of banners and the ⓘ popover.
 */
export function StatusStrip({
  status,
  snap,
  text,
  rules,
  actions,
  sound,
  notices,
  showPath = true,
}: {
  status: HubStatus;
  snap: HubRouterSnapshot;
  text?: { device: number; cloud: number };
  rules?: Map<string, Rule>;
  /** What can be done about the status (download Gemini Nano, check cameras in the cloud). */
  actions?: ReactNode;
  /** The "Sound is off" chip; it sits on the first line so leaving moves nothing. */
  sound?: ReactNode;
  /** Already in order: errors, then warnings. */
  notices?: ReactNode;
  /** False on an empty hub: nothing is watched, so there is no path to draw yet. */
  showPath?: boolean;
}) {
  return (
    <section className={`hub-status status-${status.tone}`} aria-label="Home status">
      <div className="status-main">
        <div className="status-say">
          {/* The chip shares the headline's line and is no taller, so its leaving moves nothing. */}
          <div className="status-line">
            <p className="status-headline" aria-live="polite">
              {status.tone === "alarm" && <SevMark severity="critical" />}
              <span>{status.headline}</span>
            </p>
            {sound}
          </div>
          {status.detail && <p className="status-detail">{status.detail}</p>}
        </div>
        {actions}
      </div>
      {showPath && <HybridPanel snap={snap} text={text} rules={rules} />}
      <div className="status-notices">{notices}</div>
    </section>
  );
}
