import { Link } from "react-router";
import { MODES, getLastMode, setLastMode, type Mode } from "../../modes";
import { BellIcon, CameraIcon, HubIcon } from "./icons";

const ICON: Record<Mode, typeof HubIcon> = { hub: HubIcon, node: CameraIcon, alerts: BellIcon };

export function ModePicker() {
  const last = getLastMode();
  return (
    <>
      <h1>What is this device?</h1>
      <p className="muted">Pick once per device. You can switch any time from the header.</p>
      <nav className="modes">
        {MODES.map((m) => {
          const Icon = ICON[m.mode];
          return (
            <Link key={m.mode} to={m.path} className="card mode-card" onClick={() => setLastMode(m.mode)}>
              <Icon />
              <strong>{m.label}</strong>
              <span className="muted">{m.blurb}</span>
              {last === m.mode && <em>Last used on this device</em>}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
