// The first screen's footer (P40, brief §8): a full-width primary button and the privacy line.
// P14 passes the real "Try the demo" action; without one this renders nothing, so no dead button ships.
export type FirstScreenFooterAction = { label: string; onClick: () => void; busy?: boolean };

export function FirstScreenFooter({ action }: { action?: FirstScreenFooterAction }) {
  if (!action) return null;
  return (
    <footer className="first-cta">
      <button className="primary block" disabled={action.busy} onClick={action.onClick}>
        {action.label}
      </button>
      <p className="muted small">Pictures stay on your devices unless something is probably wrong.</p>
    </footer>
  );
}
