// Drawn for this project (P42, mark updated P129): a phone outline with the Hearthguard mark's camera
// and signal arcs inside, for the "scan the QR code" state. Lines in currentColor (set to --accent-line),
// arcs in --flame.
export function NodeEmptyArt() {
  return (
    <svg className="node-art-svg" viewBox="0 0 96 96" width="96" height="96" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="27" y="8" width="42" height="80" rx="8" />
        <path d="M42 15h12" />
      </g>
      <g fill="none" stroke="var(--flame)" strokeWidth="2.5" strokeLinecap="round">
        <path className="mark-arc" d="M40.21 58.5A9 9 0 1 1 55.79 58.5" />
        <path className="mark-arc" d="M34.14 62A16 16 0 1 1 61.86 62" />
      </g>
      <circle cx="48" cy="54" r="3.2" fill="currentColor" />
    </svg>
  );
}
