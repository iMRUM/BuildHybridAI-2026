import { Link } from "react-router";
import { MODES, getLastMode, setLastMode, type Mode } from "../../modes";
import { BellIcon, CameraIcon, HubIcon } from "./icons";
import { FirstScreenFooter, type FirstScreenFooterAction } from "./FirstScreenFooter";
import { FirstScreenPicture } from "../art/pictures";
import { isPhone } from "./device";

const ICON: Record<Mode, typeof HubIcon> = { hub: HubIcon, node: CameraIcon, alerts: BellIcon };

/**
 * "What is this device?" (P78, decision 2): the painting as a fading band (into either theme, P90), and cards that
 * know the device. On a phone Alerts is outlined and Hub is dimmed with the reason (still a working
 * link); on a laptop Hub is outlined. No "suggested" tag: the outline says it.
 */
export function ModePicker({ demo, phone = isPhone() }: { demo?: FirstScreenFooterAction; phone?: boolean }) {
  const last = getLastMode();
  const suggested: Mode = phone ? "alerts" : "hub";
  return (
    <section className="first-screen modes-screen">
      <div className="modes-band" aria-hidden="true">
        <FirstScreenPicture className="modes-picture" />
      </div>
      <h1>What is this device?</h1>
      <p className="muted">Pick once. You can switch any time from the menu at the top.</p>
      <nav className="modes" aria-label="Modes">
        {MODES.map((m) => {
          const Icon = ICON[m.mode];
          const dim = phone && m.mode === "hub";
          const cls = ["card", "mode-card", m.mode === suggested && "suggested", dim && "dimmed"].filter(Boolean).join(" ");
          return (
            <Link key={m.mode} to={m.path} className={cls} onClick={() => setLastMode(m.mode)}>
              <Icon />
              <span className="mode-text">
                <strong>{m.label}</strong>
                <span className="muted">{dim ? "Best on a laptop: it needs Chrome's on-device AI" : m.blurb}</span>
                {last === m.mode && <em>Last used on this device</em>}
              </span>
            </Link>
          );
        })}
      </nav>
      <FirstScreenFooter action={demo} />
    </section>
  );
}
