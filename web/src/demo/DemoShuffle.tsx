// P84: "Shuffle clip" on a demo camera tile. Picks another clip for that camera (clips.ts) and restarts the
// camera, which reads its clip again at start (sources/file.ts). A camera that had no clip yet (one of the new
// generated-only ones) is restarted once the manifest arrives.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { isDemoSource } from "./catalog";
import { clipsFor, demoClipUrl, loadManifest, onDemoClipChange, shuffle } from "./clips";
import "./demo.css";

const ShuffleIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable={false} width={20} height={20}>
    <path d="M3 7h3.5c2 0 3.2 1 4.3 2.6l2.4 4.8C14.3 16 15.5 17 17.5 17H21" />
    <path d="M3 17h3.5c1.4 0 2.4-.5 3.2-1.4M13.3 8.4C14.1 7.5 15.1 7 16.5 7H21" />
    <path d="M18 4l3 3-3 3M18 14l3 3-3 3" />
  </svg>
);

type Props = { sourceId: string; onShuffled(): void; fetchFn?: typeof fetch };

export function DemoShuffle({ sourceId, onShuffled, fetchFn }: Props) {
  const [count, setCount] = useState(() => clipsFor(sourceId).length);
  const [said, setSaid] = useState<string | null>(null);
  const restart = useRef(onShuffled);
  restart.current = onShuffled;

  // P87: a shuffle here or an auto-advance (sources/file.ts) changes the clip; either way the camera restarts.
  useEffect(() => onDemoClipChange(sourceId, () => restart.current()), [sourceId]);

  useEffect(() => {
    let live = true;
    const hadClip = !!demoClipUrl(sourceId);
    void loadManifest(fetchFn).then(() => {
      if (!live) return;
      setCount(clipsFor(sourceId).length);
      if (!hadClip && demoClipUrl(sourceId)) onShuffled();
    });
    return () => {
      live = false;
    };
    // Once per camera: onShuffled changes identity on every hub render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceId, fetchFn]);

  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(null), 3000);
    return () => clearTimeout(t);
  }, [said]);

  const click = () => {
    const next = shuffle(sourceId);
    if (!next) return;
    const all = clipsFor(sourceId);
    setSaid(`${next.title} · ${all.findIndex((c) => c.url === next.url) + 1} of ${all.length}`);
  };

  return (
    <span className="demo-shuffle">
      <span role="status" className="demo-shuffle-said muted small">
        {said ?? ""}
      </span>
      <button type="button" className="demo-shuffle-button" aria-label="Shuffle clip" title="Shuffle clip" disabled={count < 2} onClick={click}>
        <ShuffleIcon />
      </button>
    </span>
  );
}

/** The tile extra for a guest hub's camera: the shuffle button on demo cameras, nothing on others. */
export function demoTileExtra(sourceId: string, restart: () => void): ReactNode | undefined {
  return isDemoSource(sourceId) ? <DemoShuffle sourceId={sourceId} onShuffled={restart} /> : undefined;
}

