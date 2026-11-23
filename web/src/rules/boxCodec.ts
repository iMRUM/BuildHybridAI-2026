// P74: cloud boxes kept with an event, as one string on its cloud verdict.
// Spec: docs/superpowers/specs/2026-11-23-p74-boxes-in-alerts-design.md
// Form: "<r|p>|<label 1..24>|ymin,xmin,ymax,xmax" joined by ";", at most 8, coordinates 0..1000
// (Gemini's box_2d). A string, not a list of maps, because the event rules already sit near
// Firestore's 1000-expression limit and one regex is the only check that fits (firestore.rules).
import type { StoredBox } from "./model";

export const MAX_STORED_BOXES = 8;
const MAX_LABEL = 24;
const KIND_CODE = { rule: "r", person: "p" } as const;
/** Any surrogate: an emoji or other character outside the basic plane, or half of one. */
const SURROGATE = /[\uD800-\uDFFF]/g;

type LooseBox = { label: string; box: readonly number[]; kind: string; ruleId?: string };

function bound(b: LooseBox): StoredBox | null {
  if (b.kind !== "rule" && b.kind !== "person") return null;
  // Labels keep basic-plane characters only. Emoji cost the rules' regex more (8 emoji labels
  // went over Firestore's 1000-expression limit in a probe, losing the verdict write), and
  // half an emoji might be refused outright. Then a 24-unit cut is a 24-character cut.
  const clean = typeof b.label === "string" ? b.label.replace(SURROGATE, "").replace(/[|;]/g, " ").replace(/\s+/g, " ").trim() : "";
  const label = clean.slice(0, MAX_LABEL).trim();
  if (!label) return null;
  if (!Array.isArray(b.box) || b.box.length !== 4 || !b.box.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const [y0, x0, y1, x1] = b.box.map((n) => Math.min(1000, Math.max(0, Math.round(n))));
  if (y0 >= y1 || x0 >= x1) return null;
  return { label, box: [y0, x0, y1, x1], kind: b.kind };
}

/** The verdict's `boxes` string, or undefined when no valid box is left (no key is written). */
export function encodeBoxes(boxes: readonly LooseBox[] | undefined): string | undefined {
  if (!boxes) return undefined;
  const parts = boxes
    .map(bound)
    .filter((b): b is StoredBox => b !== null)
    .slice(0, MAX_STORED_BOXES)
    .map((b) => `${KIND_CODE[b.kind]}|${b.label}|${b.box.join(",")}`);
  return parts.length > 0 ? parts.join(";") : undefined;
}

// P75: a coordinate is 0..1000 with no leading zero ("0100" is refused), the same atom as firestore.rules.
const N = "(1000|0|[1-9][0-9]{0,2})";
const PART = new RegExp(`^([rp])\\|([^|;]{1,24})\\|${N},${N},${N},${N}$`, "u");

/** The boxes stored on an event; bad parts are skipped, anything but a string reads as none. */
export function decodeBoxes(s: unknown): StoredBox[] {
  if (typeof s !== "string" || s === "") return [];
  const out: StoredBox[] = [];
  for (const part of s.split(";").slice(0, MAX_STORED_BOXES)) {
    const m = PART.exec(part);
    if (!m) continue;
    const box = bound({ label: m[2], box: m.slice(3).map(Number), kind: m[1] === "r" ? "rule" : "person" });
    if (box && box.box.every((n, i) => n === Number(m[3 + i]))) out.push(box);
  }
  return out;
}
