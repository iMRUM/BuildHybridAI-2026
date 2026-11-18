import { useEffect, useMemo, useState } from "react";
import { db } from "../../firebase/app";
import { watchEvents } from "../../rules/eventsRepo";
import type { EventDoc, Rule } from "../../rules/model";
import { watchRules } from "../../rules/rulesRepo";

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

/** Effective rules by id (for decision paths and rule severity). */
export function useRuleIndex(hid: string, watch: typeof watchRules = watchRules): Map<string, Rule> {
  const [rules, setRules] = useState<Rule[]>([]);
  useEffect(() => watch(db, hid, setRules), [hid, watch]);
  return useMemo(() => new Map(rules.map((r) => [r.id, r])), [rules]);
}
