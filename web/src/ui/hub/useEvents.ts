import { useEffect, useState } from "react";
import { db } from "../../firebase/app";
import { watchEvents } from "../../rules/eventsRepo";
import type { EventDoc } from "../../rules/model";

export type EventsState =
  | { status: "loading" }
  | { status: "ready"; events: EventDoc[] }
  | { status: "error"; message: string; retry: () => void };

export const TIMELINE_LIMIT = 50;

/** Newest-first household events, live. */
export function useEvents(hid: string, watch: typeof watchEvents = watchEvents): EventsState {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<EventsState>({ status: "loading" });

  useEffect(() => {
    setState({ status: "loading" });
    return watch(db, hid, (events) => setState({ status: "ready", events }), {
      limit: TIMELINE_LIMIT,
      onError: (e) => setState({ status: "error", message: e.message, retry: () => setAttempt((n) => n + 1) }),
    });
  }, [hid, watch, attempt]);

  return state;
}
