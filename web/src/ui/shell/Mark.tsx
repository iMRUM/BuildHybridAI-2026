// The Hearthguard mark (P39/P40, docs/design/mark.svg): a hanging lantern with a flame, "a light kept on".
// Drawn for this project. Lantern in --accent-line, flame in --flame, so it reads in both themes.
export function Mark({ className, size }: { className?: string; size?: number }) {
  return (
    <svg className={className} viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" focusable="false">
      <g stroke="var(--accent-line)" strokeWidth="2.4" strokeLinecap="round" fill="none">
        <path d="M12.6 8.2a3.4 3.4 0 0 1 6.8 0" strokeWidth="2.2" />
        <rect x="8.5" y="11" width="15" height="15.5" rx="4.5" />
        <path d="M10.5 28.6h11" />
      </g>
      <path d="M11 8.5h10l1.6 2.5H9.4Z" fill="var(--accent-line)" />
      <path
        d="M16 13.8c2.3 2 3.4 3.7 3.4 5.6a3.4 3.4 0 0 1-6.8 0c0-1.2.5-2.3 1.3-3.1.2.9.7 1.5 1.3 1.8-.2-1.6.1-3 .8-4.3Z"
        fill="var(--flame)"
      />
    </svg>
  );
}
