// The Hearthguard mark (P129, docs/design/mark.svg): the app icon (P128, assets/generated/P128/appIcon.png)
// drawn as a line mark: a phone camera under two signal arcs, "any phone becomes a camera".
// Same geometry as web/public/favicon.svg. Phone in --accent-line, arcs in --flame, so it reads in both themes.
export function Mark({ className, size }: { className?: string; size?: number }) {
  return (
    <svg
      className={className}
      viewBox="0 0 32 32"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      data-mark="phone-arcs"
    >
      <g fill="none" strokeLinecap="round" strokeWidth="2.4">
        <path className="mark-arc" stroke="var(--flame)" d="M8.64 21.75A8.5 8.5 0 1 1 23.36 21.75" />
        <path className="mark-arc" stroke="var(--flame)" d="M4.31 24.25A13.5 13.5 0 1 1 27.69 24.25" />
        <rect className="mark-phone" stroke="var(--accent-line)" x="12.2" y="15.2" width="7.6" height="14.8" rx="2.2" />
      </g>
      <circle cx="16" cy="18.9" r="1.4" fill="var(--accent-line)" />
    </svg>
  );
}
