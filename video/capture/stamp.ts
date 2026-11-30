// A time stamp drawn into each recorded page, so video time can be mapped back to take time (P19).
// Playwright's screencast drifts under load (take-02: the hub video ran 623 s for a 553 s take).
// The page draws BITS black/white squares at its bottom-left corner: centiseconds since `base`.

export const BITS = 20;
export const CELL = 8;

/** Init script source for context.addInitScript: draws the stamp every animation frame. */
export function stampScript(base: number): string {
  return `(() => {
    const BITS = ${BITS}, CELL = ${CELL}, BASE = ${base};
    const draw = () => {
      let el = document.getElementById("__hg_stamp");
      if (!el && document.body) {
        el = document.createElement("canvas");
        el.id = "__hg_stamp";
        el.width = BITS * CELL; el.height = CELL;
        el.style.cssText = "position:fixed;left:0;bottom:0;width:" + BITS * CELL + "px;height:" + CELL + "px;z-index:2147483647;pointer-events:none;image-rendering:pixelated";
        document.body.appendChild(el);
      }
      if (el) {
        const v = Math.floor((Date.now() - BASE) / 10);
        const g = el.getContext("2d");
        for (let i = 0; i < BITS; i++) { g.fillStyle = (v >> (BITS - 1 - i)) & 1 ? "#fff" : "#000"; g.fillRect(i * CELL, 0, CELL, CELL); }
      }
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  })();`;
}

/** Reads one stamp from a row of gray pixels (the stamp's middle row). Null when it does not look like a stamp. */
export function decodeRow(gray: Uint8Array | number[]): number | null {
  if (gray.length < BITS * CELL) return null;
  let v = 0;
  for (let i = 0; i < BITS; i++) {
    const px = gray[i * CELL + Math.floor(CELL / 2)];
    if (px > 90 && px < 165) return null; // neither black nor white: no stamp here
    v = (v << 1) | (px >= 165 ? 1 : 0);
  }
  if (v === 0 || v === (1 << BITS) - 1) return null; // blank page: all black or all white
  return v * 10; // ms since base
}

/**
 * Builds the map from take time to video time from decoded samples [videoSec, msSinceBase].
 * Drops samples that go backwards or jump (bad decodes). Returns a function take-sec → video-sec.
 */
export function timeMap(samples: [number, number | null][], t0Ms: number): (takeSec: number) => number {
  const pts: [number, number][] = [];
  for (const [vs, ms] of samples) {
    if (ms === null) continue;
    const ts = (ms - t0Ms) / 1000;
    const last = pts[pts.length - 1];
    if (last && (ts < last[1] || ts - last[1] > 30)) continue;
    pts.push([vs, ts]);
  }
  if (pts.length < 2) throw new Error("no time stamps decoded from the video");
  return (takeSec: number) => {
    let i = pts.findIndex(([, ts]) => ts >= takeSec);
    if (i <= 0) i = i === 0 ? 1 : pts.length - 1;
    const [v0, t0] = pts[i - 1], [v1, t1] = pts[i];
    return t1 === t0 ? v0 : v0 + ((takeSec - t0) * (v1 - v0)) / (t1 - t0);
  };
}
