import { useEffect, useState } from "react";
import { db } from "../../../firebase/app";
import type { Rule } from "../../../rules/model";
import { watchRules } from "../../../rules/rulesRepo";

export type RulesState =
  | { status: "loading" }
  | { status: "ready"; rules: Rule[] }
  | { status: "error"; message: string; retry: () => void };

/** Effective rules (built-ins merged with overrides, then custom rules), live. */
export function useRules(hid: string, watch: typeof watchRules = watchRules): RulesState {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<RulesState>({ status: "loading" });

  useEffect(() => {
    setState({ status: "loading" });
    return watch(
      db,
      hid,
      (rules) => setState({ status: "ready", rules }),
      (e) => setState({ status: "error", message: e.message, retry: () => setAttempt((n) => n + 1) }),
    );
  }, [hid, watch, attempt]);

  return state;
}
