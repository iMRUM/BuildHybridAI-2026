import { Link } from "react-router";
import { MODES, getLastMode, setLastMode } from "../../modes";

export function ModePicker() {
  const last = getLastMode();
  return (
    <>
      <h2>What is this device?</h2>
      <nav className="modes">
        {MODES.map((m) => (
          <Link key={m.mode} to={m.path} className="card" onClick={() => setLastMode(m.mode)}>
            <strong>{m.label}</strong>
            <span>{m.blurb}</span>
            {last === m.mode && <em>Last used on this device</em>}
          </Link>
        ))}
      </nav>
    </>
  );
}
