// The Hearthguard mark (P15): a shield holding a small flame, drawn for this project.
export function Mark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path
        d="M16 2.5 4.5 7v8.2c0 7 4.8 12.4 11.5 14.3 6.7-1.9 11.5-7.3 11.5-14.3V7L16 2.5Z"
        fill="var(--accent)"
      />
      <path
        d="M16 9.5c2.9 2.6 4.6 5 4.6 7.6a4.6 4.6 0 0 1-9.2 0c0-1.6.7-3 1.8-4.2.2 1.3.9 2.2 1.8 2.6-.3-2.2.1-4.1 1-6Z"
        fill="var(--accent-fg)"
        opacity="0.95"
      />
    </svg>
  );
}
