// Source-kind line icons drawn for the hub (P41), in the style of ui/shell/icons.tsx: 24×24, currentColor stroke.
import type { SVGProps } from "react";
import { CameraIcon as PhoneIcon, MicIcon } from "../shell/icons";

const base = (p: SVGProps<SVGSVGElement>) => ({
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  focusable: false,
  ...p,
});

/** A laptop or USB webcam: a lens on a small stand. */
export const WebcamIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="12" cy="10" r="6.5" />
    <circle cx="12" cy="10" r="2.5" />
    <path d="M8.5 21h7M12 16.5V21" />
  </svg>
);

/** A video file: a strip of film. */
export const FilmIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="3.5" y="4" width="17" height="16" rx="2" />
    <path d="M7.5 4v16M16.5 4v16M3.5 9h4M3.5 15h4M16.5 9h4M16.5 15h4" />
  </svg>
);

/** A network (RTSP) camera: a box camera on a wall bracket. */
export const NetCamIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <rect x="3" y="6" width="14" height="8" rx="2" />
    <path d="M17 9l4-2v6l-4-2M8 14v3H4M4 15v4" />
  </svg>
);

export { MicIcon, PhoneIcon };
