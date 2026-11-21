// Drawn for this project (P42): a phone outline with the Hearthguard lantern inside, for the
// "scan the QR code" state. Lines in currentColor (set to --accent-line), flame in --flame.
export function NodeEmptyArt() {
  return (
    <svg className="node-art-svg" viewBox="0 0 96 96" width="96" height="96" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="27" y="8" width="42" height="80" rx="8" />
        <path d="M42 15h12" />
        <path d="M43.5 37a4.5 4.5 0 0 1 9 0" />
        <rect x="38" y="41" width="20" height="21" rx="6" />
        <path d="M40.5 66h15" />
      </g>
      <path d="M39 37.5h18l2 3.5H37Z" fill="currentColor" />
      <path
        d="M48 44.8c3 2.6 4.5 4.9 4.5 7.4a4.5 4.5 0 0 1-9 0c0-1.6.7-3 1.7-4.1.3 1.2.9 2 1.7 2.4-.3-2.1.1-4 1.1-5.7Z"
        fill="var(--flame)"
      />
    </svg>
  );
}
