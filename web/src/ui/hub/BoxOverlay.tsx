// P72: labelled boxes over a tile's live video. Boxes come from the cloud check that already ran.
// Plain positioned elements (not SVG), so labels never stretch with the tile.
import { useEffect, useState, type CSSProperties } from "react";
import type { Box } from "../../inference/cloud/boxes";
import { coverRect } from "./boxes";
import "./boxOverlay.css";

type Measure = { video: { w: number; h: number }; el: { w: number; h: number } } | null;

function useMeasure(video: HTMLVideoElement | null): Measure {
  const [m, setM] = useState<Measure>(null);
  useEffect(() => {
    if (!video) return;
    const update = () => {
      const el = video.getBoundingClientRect();
      setM(video.videoWidth > 0 && el.width > 0 ? { video: { w: video.videoWidth, h: video.videoHeight }, el: { w: el.width, h: el.height } } : null);
    };
    update();
    video.addEventListener("loadedmetadata", update);
    video.addEventListener("resize", update);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    ro?.observe(video);
    return () => {
      video.removeEventListener("loadedmetadata", update);
      video.removeEventListener("resize", update);
      ro?.disconnect();
    };
  }, [video]);
  return m;
}

/**
 * "cover" (a tile's cropped video): pixel placement once the video reports its size, nothing before.
 * "whole" (P74's uncropped alert image): box space as plain percentages.
 */
function placement(b: Box, m: Measure, fit: "cover" | "whole"): CSSProperties | null {
  if (fit === "whole") {
    const [y0, x0, y1, x1] = b.box;
    return { left: `${x0 / 10}%`, top: `${y0 / 10}%`, width: `${(x1 - x0) / 10}%`, height: `${(y1 - y0) / 10}%` };
  }
  if (!m) return null;
  const r = coverRect(b.box, m.video, m.el);
  return r && { left: r.x, top: r.y, width: r.w, height: r.h };
}

export function BoxOverlay({ boxes, video, fit }: { boxes: Box[]; video: HTMLVideoElement | null; fit: "cover" | "whole" }) {
  const m = useMeasure(fit === "cover" ? video : null);
  // Hidden from screen readers: the visible caption next to it says where the boxes came from.
  return (
    <div className="box-overlay" aria-hidden="true">
      {boxes.map((b, i) => {
        const style = placement(b, m, fit);
        if (!style) return null;
        return (
          <div key={i} className={`box ${b.kind === "person" ? "box-person" : "box-rule"}`} style={style}>
            <span className="box-label">{b.label}</span>
          </div>
        );
      })}
    </div>
  );
}
