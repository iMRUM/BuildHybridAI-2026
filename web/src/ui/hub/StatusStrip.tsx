import type { ReactNode } from "react";
import type { Rule } from "../../rules/model";
import { HeaderPortal } from "../shell/HeaderSlot";
import { HybridPanel } from "./HybridPanel";
import type { HubStatus } from "./hubState";
import type { HubRouterSnapshot } from "./routerPort";
import { SevMark } from "./SourceTile";

/**
 * The hub's status (critique 2026-11-28, brief §6), in the top bar: one sentence saying whether the
 * home is OK, the path of light beside it as a single line, and "How it decided" opening the numbers
 * as a dropdown. What needs reading or doing about it (notices, most serious first, and the buttons
 * that fix them) stays in the page, under the bar, and only takes room when there is something to say.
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
  /** The "Sound is off" chip; it sits beside the headline so leaving moves nothing. */
  sound?: ReactNode;
  /** Already in order: errors, then warnings. */
  notices?: ReactNode;
  /** False on an empty hub: nothing is watched, so there is no path to draw yet. */
  showPath?: boolean;
}) {
  return (
    <>
      <HeaderPortal>
        <section className={`hub-statusbar status-${status.tone}`} aria-label="Home status">
          <p className="status-headline" aria-live="polite">
            {status.tone === "alarm" && <SevMark severity="critical" />}
            <span>{status.headline}</span>
          </p>
          {status.detail && <p className="sr-only">{status.detail}</p>}
          {sound}
          {showPath && <HybridPanel snap={snap} text={text} rules={rules} compact />}
        </section>
      </HeaderPortal>
      <div className="status-notes">
        {actions && <div className="status-actions">{actions}</div>}
        <div className="status-notices">{notices}</div>
      </div>
    </>
  );
}
