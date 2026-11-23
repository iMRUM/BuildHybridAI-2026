// P72: pure helpers for the tile's box overlay.
import type { Box } from "../../inference/cloud/boxes";
import type { HubRouterSnapshot } from "./routerPort";

export type Size = { w: number; h: number };
export type Rect = { x: number; y: number; w: number; h: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Where a 0..1000 box lands in an element showing the video with `object-fit: cover`
 * (centred, scaled to fill, the overflow cropped). Clipped to the element; null when
 * nothing of it is visible or the video has no size yet.
 */
export function coverRect(box: Box["box"], video: Size, el: Size): Rect | null {
  if (video.w <= 0 || video.h <= 0 || el.w <= 0 || el.h <= 0) return null;
  const scale = Math.max(el.w / video.w, el.h / video.h);
  const dw = video.w * scale;
  const dh = video.h * scale;
  const ox = (el.w - dw) / 2;
  const oy = (el.h - dh) / 2;
  const [y0, x0, y1, x1] = box;
  const left = Math.max(0, ox + (x0 / 1000) * dw);
  const top = Math.max(0, oy + (y0 / 1000) * dh);
  const right = Math.min(el.w, ox + (x1 / 1000) * dw);
  const bottom = Math.min(el.h, oy + (y1 / 1000) * dh);
  if (right - left < 1 || bottom - top < 1) return null;
  return { x: r2(left), y: r2(top), w: r2(right - left), h: r2(bottom - top) };
}

/** The newest boxes the router returned for this source (P75: kept apart from the log); null = none yet. */
export function latestBoxes(byId: HubRouterSnapshot["latestBoxes"] | null, sourceId: string): { boxes: Box[]; at: number } | null {
  return byId?.[sourceId] ?? null;
}

/** P76: the box labels as captions say them, in box order, each once ("flame, person"). */
export function boxLabels(boxes: Box[]): string {
  return [...new Set(boxes.map((b) => b.label))].join(", ");
}
