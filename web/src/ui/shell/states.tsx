import type { ReactNode } from "react";
// Shared empty / loading / error states (P15). Every screen renders these, never ad-hoc text.

export function Loading({ label }: { label: string }) {
  return (
    <p className="state-loading muted" role="status">
      <span className="spinner" aria-hidden="true" />
      {label}
    </p>
  );
}

export function Empty({
  title,
  hint,
  action,
  art,
  extra,
}: {
  title: string;
  /** More first-run actions under the main one (the hub leaves room for P14's "Try the demo"). */
  extra?: ReactNode;
  /** Decorative art above the title (P43): drawn SVG or a picture; hidden from assistive tech. */
  art?: ReactNode;
  hint?: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="state-empty">
      {art && (
        <div className="state-art" aria-hidden="true">
          {art}
        </div>
      )}
      <p className="state-title">{title}</p>
      {hint && <p className="muted">{hint}</p>}
      {action && (
        <button className="primary" onClick={action.onClick}>
          {action.label}
        </button>
      )}
      {extra}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  title,
}: {
  message: string;
  onRetry?: () => void;
  /** Tooltip, e.g. the raw error for debugging. */
  title?: string;
}) {
  return (
    <div className="banner error state-error" role="alert" title={title}>
      <span>{message}</span>
      {onRetry && (
        <button className="compact" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}
