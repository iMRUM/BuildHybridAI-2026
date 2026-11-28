// "While you were away" window (P36): since the hub tab was last seen, capped at 24 h.
import { useEffect, useRef, useState } from "react";
import type { EventDoc } from "../../../rules/model";
import { listEventsSince } from "../../../rules/eventsRepo";
import { db } from "../../../firebase/app";

export const DAY_MS = 86_400_000;
export const DIGEST_EVENT_LIMIT = 500;
const WRITE_EVERY_MS = 30_000;

export const lastSeenKey = (hid: string) => `hearthguard.hubLastSeen.${hid}`;

/** Shorter gaps (a reload, a quick tab switch) are not "out": the card shows the last 24 h. */
export const AWAY_MIN_MS = 2 * 60_000;

/** Whether the hub was really left: last seen at least AWAY_MIN_MS ago (P14 review of the hub critique). */
export function wasAway(lastSeen: number | null, now: number): boolean {
  return lastSeen !== null && Number.isFinite(lastSeen) && now - lastSeen >= AWAY_MIN_MS;
}

export function digestWindowStart(lastSeen: number | null, now: number): number {
  if (lastSeen !== null && !wasAway(lastSeen, now)) return now - DAY_MS;
  if (lastSeen !== null && Number.isFinite(lastSeen) && lastSeen >= now - DAY_MS && lastSeen <= now) return lastSeen;
  return now - DAY_MS;
}

const store = (s?: Storage): Storage | undefined => s ?? (typeof localStorage !== "undefined" ? localStorage : undefined);

export function readLastSeen(hid: string, storage?: Storage): number | null {
  try {
    const raw = store(storage)?.getItem(lastSeenKey(hid));
    if (raw == null || !/^\d+$/.test(raw)) return null;
    return Number(raw);
  } catch {
    return null;
  }
}

export function writeLastSeen(hid: string, at: number, storage?: Storage): void {
  try {
    store(storage)?.setItem(lastSeenKey(hid), String(Math.round(at)));
  } catch {
    // Private mode or storage full: the digest falls back to the last 24 h.
  }
}

/**
 * The last-seen time stored before this visit (the window start). It moves only when a hidden
 * tab is shown again: then it is the time the tab was hidden. While the tab is visible, "now"
 * is written every 30 s, on hide and on pagehide.
 */
export function useLastSeen(hid: string, hidden: boolean, storage?: Storage): number | null {
  const [seen, setSeen] = useState(() => readLastSeen(hid, storage));
  const wasHidden = useRef(hidden);
  useEffect(() => {
    if (hidden) {
      if (!wasHidden.current) writeLastSeen(hid, Date.now(), storage);
      wasHidden.current = true;
      return;
    }
    if (wasHidden.current) setSeen(readLastSeen(hid, storage));
    wasHidden.current = false;
    writeLastSeen(hid, Date.now(), storage);
    const t = setInterval(() => writeLastSeen(hid, Date.now(), storage), WRITE_EVERY_MS);
    const onHide = () => writeLastSeen(hid, Date.now(), storage);
    window.addEventListener("pagehide", onHide);
    return () => {
      clearInterval(t);
      window.removeEventListener("pagehide", onHide);
    };
  }, [hid, hidden, storage]);
  return seen;
}

export type WindowEvents = { status: "loading" } | { status: "ready"; events: EventDoc[] } | { status: "error"; message: string };

export type ListEvents = (hid: string, since: number, max: number) => Promise<EventDoc[]>;
export const firestoreListEvents: ListEvents = (hid, since, max) => listEventsSince(db, hid, since, max);

/** One-shot events since `since`; re-fetched when `refreshKey` changes. */
export function useWindowEvents(hid: string, since: number, refreshKey: number, list: ListEvents = firestoreListEvents): WindowEvents {
  const [state, setState] = useState<WindowEvents>({ status: "loading" });
  useEffect(() => {
    let live = true;
    setState({ status: "loading" });
    list(hid, since, DIGEST_EVENT_LIMIT).then(
      (events) => live && setState({ status: "ready", events }),
      (e: unknown) => live && setState({ status: "error", message: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      live = false;
    };
  }, [hid, since, refreshKey, list]);
  return state;
}
