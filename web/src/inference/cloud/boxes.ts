// P72: labelled boxes Gemini returns on cloud checks that already run (no detector library).
// Spec: docs/superpowers/specs/2026-11-23-p72-bounding-box-overlay-design.md
// Coordinates are Gemini's native box_2d: [ymin, xmin, ymax, xmax], integers 0..1000.
import { Schema, type ObjectSchema } from "firebase/ai";

export type Box = { label: string; box: [number, number, number, number]; kind: "rule" | "person"; ruleId?: string };

export const MAX_BOXES = 8;
const MAX_LABEL = 24;
/** A box covering this share of the frame or more is the model's "whole image" non-answer (P72 spike). */
const MAX_AREA = 0.95;

export const BOX_PROMPT = [
  "Also return boxes on the last frame:",
  '"boxes": one box around each thing that makes the rule true; [] when it does not match.',
  '"people": one box per real human being you can see; [] when there is none.',
  'Each box is {"label": "<1-2 words>", "box_2d": [ymin, xmin, ymax, xmax]} with integers from 0 to 1000 relative to the image height and width.',
].join("\n");

export function boxSchemaItem(): ObjectSchema {
  return Schema.object({ properties: { label: Schema.string(), box_2d: Schema.array({ items: Schema.integer() }) } });
}

const clamp = (n: number) => Math.min(1000, Math.max(0, Math.round(n)));

function toBox(o: unknown, kind: Box["kind"], ruleId?: string): Box | null {
  if (typeof o !== "object" || o === null) return null;
  const { label, box_2d } = o as Record<string, unknown>;
  if (typeof label !== "string" || !Array.isArray(box_2d) || box_2d.length !== 4) return null;
  if (!box_2d.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const [y0, x0, y1, x1] = (box_2d as number[]).map(clamp);
  if (y0 >= y1 || x0 >= x1) return null;
  if (((y1 - y0) * (x1 - x0)) / 1e6 >= MAX_AREA) return null;
  return { label: label.trim().slice(0, MAX_LABEL), box: [y0, x0, y1, x1], kind, ...(ruleId !== undefined ? { ruleId } : {}) };
}

export function parseBoxes(raw: unknown, kind: Box["kind"], ruleId?: string): Box[] {
  if (!Array.isArray(raw)) return [];
  return capBoxes(raw.map((o) => toBox(o, kind, ruleId)).filter((b): b is Box => b !== null));
}

export function capBoxes(boxes: Box[]): Box[] {
  return boxes.slice(0, MAX_BOXES);
}
