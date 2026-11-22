// How many text-assistant answers ran on-device vs in the cloud (P36), for the hybrid strip.
import { useSyncExternalStore } from "react";
import type { AnswerSource } from "./assistant";

export type TextCounts = { device: number; cloud: number };
export type TextTally = { record(s: AnswerSource): void; get(): TextCounts; subscribe(cb: () => void): () => void };

export function createTextTally(): TextTally {
  let counts: TextCounts = { device: 0, cloud: 0 };
  const subs = new Set<() => void>();
  return {
    record(s) {
      // Only model answers count; "log" answers had no model.
      if (s !== "device" && s !== "cloud") return;
      counts = { ...counts, [s]: counts[s] + 1 };
      subs.forEach((cb) => cb());
    },
    get: () => counts,
    subscribe(cb) {
      subs.add(cb);
      return () => subs.delete(cb);
    },
  };
}

export const textTally = createTextTally();

export function useTextTally(t: TextTally = textTally): TextCounts {
  return useSyncExternalStore(t.subscribe, t.get);
}
