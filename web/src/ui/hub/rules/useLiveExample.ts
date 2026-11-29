// P85: the new-rule box's example shows what a camera sees right now (on-device Nano),
// asked every 6 s while the box is open and empty. Falls back to the fixed example.
import { useEffect, useRef, useState } from "react";

export const LIVE_EXAMPLE_MS = 6_000;
export const FIXED_EXAMPLE = "Tell me if the dog gets on the sofa…";

export type LiveScene = { sourceName: string; scene: string };
export type LiveExampleSource = () => Promise<LiveScene | null>;

/** "A mug" → "a mug", but "TV on the wall" and "I see…" stay as written. */
const lowerFirst = (t: string) => {
  const word = t.split(/\s/, 1)[0];
  return word === "I" || /^[A-Z]{2,}\b/.test(word) ? t : t.charAt(0).toLowerCase() + t.slice(1);
};

export function formatExample(r: LiveScene): string {
  return `${r.sourceName}: ${lowerFirst(r.scene)}`;
}

/** The placeholder text. One call at a time; the next one 6 s after the last settles. */
export function useLiveExample(fetch: LiveExampleSource | undefined, active: boolean): string {
  const [text, setText] = useState(FIXED_EXAMPLE);
  // The parent passes a new function each render; keep the newest without restarting the loop.
  const fetchRef = useRef(fetch);
  fetchRef.current = fetch;
  const has = !!fetch;

  useEffect(() => {
    if (!has || !active) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      let r: LiveScene | null = null;
      try {
        r = (await fetchRef.current?.()) ?? null;
      } catch {
        r = null;
      }
      if (!alive) return;
      if (r) setText(formatExample(r));
      timer = setTimeout(() => void ask(), LIVE_EXAMPLE_MS);
    };
    void ask();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [has, active]);

  return has ? text : FIXED_EXAMPLE;
}
