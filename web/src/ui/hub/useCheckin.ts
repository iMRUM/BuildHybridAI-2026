// Wires the P34 voice check-in to the hub's router and sources, beside the action runner.
import { useEffect, useRef, useState } from "react";
import { db } from "../../firebase/app";
import { createCheckinDispatcher, type CheckinDispatcher } from "../../checkin/dispatch";
import { firebaseCheckinIO } from "../../checkin/cloudCheckin";
import { runCheckin } from "../../checkin/session";
import type { PhoneTarget } from "../../actions/runner";
import { recordCheckin } from "../../rules/eventsRepo";
import type { CheckinResult } from "../../rules/model";
import type { LiveSource } from "../../sources/types";
import type { HubRouter } from "./routerPort";
import type { HubSourceManager } from "./useHubSources";

type Sendable = LiveSource & { send: PhoneTarget["send"] };
const canSend = (s: LiveSource): s is Sendable => s.kind === "webrtc" && typeof (s as Partial<Sendable>).send === "function";

export type UseCheckinOpts = {
  router: HubRouter;
  manager: Pick<HubSourceManager, "list">;
  hid: string;
  run?: () => Promise<CheckinResult>;
  record?: (hid: string, eventId: string, r: CheckinResult) => Promise<void>;
};

/** One dispatcher per router: a confirmed fall gets a voice check-in on the device that saw it. */
export function useCheckin({ router, manager, hid, run, record }: UseCheckinOpts): CheckinDispatcher | null {
  const [dispatcher, setDispatcher] = useState<CheckinDispatcher | null>(null);
  const managerRef = useRef(manager);
  managerRef.current = manager;
  const runRef = useRef(run);
  runRef.current = run;
  const recordRef = useRef(record);
  recordRef.current = record;

  useEffect(() => {
    if (!router.onConfirmed) return;
    const d = createCheckinDispatcher({
      run: () => (runRef.current ?? (() => runCheckin(firebaseCheckinIO())))(),
      phones: () =>
        managerRef.current
          .list()
          .filter(canSend)
          .map((s) => ({ id: s.id, name: s.name, send: (cmd, o) => s.send(cmd, o) })),
      hubSourceIds: () =>
        managerRef.current
          .list()
          .filter((s) => s.kind === "local" || s.kind === "file")
          .map((s) => s.id),
      record: (eventId, r) => (recordRef.current ?? ((h, id, res) => recordCheckin(db, h, id, res)))(hid, eventId, r),
      mute: (ids, until) => router.muteAudio?.(ids, until),
    });
    const off = router.onConfirmed((e) => void d.handle(e));
    setDispatcher(d);
    return () => {
      off();
      setDispatcher((cur) => (cur === d ? null : cur));
    };
  }, [router, hid]);
  return dispatcher;
}
