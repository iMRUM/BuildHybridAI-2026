import type { PushSupport } from "../../alerts/push";

/** Push permission state for this device, with the enable button when it can be asked. */
export function PushCard({ support, onEnable, error, pending = false }: { support: PushSupport; onEnable: () => void; error?: string | null; pending?: boolean }) {
  return (
    <section className={`panel push-card${support === "default" ? " push-strip" : ""}`} aria-label="Push alerts">
      {support === "default" && <p>Get a notification on this phone when Hearthguard confirms an alert.</p>}
      {(support === "default" || (support === "granted" && error)) && (
        <button className="primary" disabled={pending} onClick={onEnable}>Enable alerts</button>
      )}
      {support === "granted" && !error && <p>Alerts are on for this device.</p>}
      {support === "denied" && (
        <p>Notifications are blocked. Open the site settings in Chrome and allow notifications, then reload.</p>
      )}
      {support === "unsupported" && <p>This browser can't receive push alerts. Use Chrome on Android or desktop.</p>}
      {error && <p className="error">Couldn't enable alerts: {error}</p>}
    </section>
  );
}
