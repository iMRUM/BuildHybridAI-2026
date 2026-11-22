import { useEffect, useState } from "react";
import { db } from "../../firebase/app";
import { watchEvent } from "../../rules/eventsRepo";
import type { EventDoc } from "../../rules/model";

export type EventState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "ready"; event: EventDoc }
  | { status: "error"; message: string };

/** One household event, live. */
export function useEvent(hid: string, eventId: string, watch: typeof watchEvent = watchEvent): EventState {
  const [state, setState] = useState<EventState>({ status: "loading" });
  useEffect(() => {
    setState({ status: "loading" });
    if (!hid || !eventId) return; // nothing to watch (e.g. another household's link)
    return watch(
      db,
      hid,
      eventId,
      (event) => setState(event ? { status: "ready", event } : { status: "missing" }),
      (e) => setState({ status: "error", message: e.message }),
    );
  }, [hid, eventId, watch]);
  return state;
}
