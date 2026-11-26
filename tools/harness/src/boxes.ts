// P72 box evidence: pure checks and drawing for tools/harness/boxes.html. No Firebase imports.
import type { Box } from "../../../web/src/inference/cloud/boxes";

export type BoxCheck = { ruleBoxed: boolean; allInFrame: boolean; degenerate: number };

const inFrame = (b: Box) => b.box.every((n) => n >= 0 && n <= 1000);
const isDegenerate = (b: Box) => b.box[0] >= b.box[2] || b.box[1] >= b.box[3];

/** A matched rule must have at least one rule box; every box must lie in the frame and have area. */
export function boxChecks(matched: boolean, boxes: Box[]): BoxCheck {
  return {
    ruleBoxed: !matched || boxes.some((b) => b.kind === "rule"),
    allInFrame: boxes.every(inFrame),
    degenerate: boxes.filter(isDegenerate).length,
  };
}

/** Draws boxes (0..1000 coordinates) on a canvas of w×h pixels, rule boxes red, people blue. */
export function drawBoxes(ctx: CanvasRenderingContext2D, w: number, h: number, boxes: Box[]): void {
  ctx.lineWidth = 3;
  ctx.font = "16px sans-serif";
  for (const b of boxes) {
    const [y0, x0, y1, x1] = b.box;
    const x = (x0 / 1000) * w;
    const y = (y0 / 1000) * h;
    const color = b.kind === "rule" ? "#e0533a" : "#93b8ff";
    ctx.strokeStyle = color;
    ctx.strokeRect(x, y, ((x1 - x0) / 1000) * w, ((y1 - y0) / 1000) * h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, ctx.measureText(b.label).width + 8, 20);
    ctx.fillStyle = "#120d0a";
    ctx.fillText(b.label, x + 4, y + 15);
  }
}

/** Evidence PNG names the dev server may write under docs/evidence/p72/. */
export function safePngName(name: string): string | null {
  return /^[a-z0-9][a-z0-9-]{0,60}\.png$/.test(name) ? name : null;
}
