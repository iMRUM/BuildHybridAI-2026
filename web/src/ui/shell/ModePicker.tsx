import { Link } from "react-router";
import { MODES, getLastMode, setLastMode, type Mode } from "../../modes";
import { BellIcon, CameraIcon, HubIcon } from "./icons";
import { Mark } from "./Mark";
import { FirstScreenFooter, type FirstScreenFooterAction } from "./FirstScreenFooter";
import { FirstScreenPicture } from "../art/pictures";

const ICON: Record<Mode, typeof HubIcon> = { hub: HubIcon, node: CameraIcon, alerts: BellIcon };

export function ModePicker({ demo }: { demo?: FirstScreenFooterAction }) {
  const last = getLastMode();
  return (
    <section className="first-screen">
      <FirstScreenPicture className="modes-picture" />
      <Mark size={64} className="first-mark" />
      <h1>What is this device?</h1>
      <p className="muted">Pick once per device. You can switch any time from the header.</p>
      <nav className="modes" aria-label="Modes">
        {MODES.map((m) => {
          const Icon = ICON[m.mode];
          return (
            <Link key={m.mode} to={m.path} className="card mode-card" onClick={() => setLastMode(m.mode)}>
              <Icon />
              <span className="mode-text">
                <strong>{m.label}</strong>
                <span className="muted">{m.blurb}</span>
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
