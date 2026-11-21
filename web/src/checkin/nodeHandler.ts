// The phone node's side of the voice check-in (P34): the hub asks, the phone speaks and listens.
import type { Handler } from "../sources/webrtc/commands";
import type { CheckinResult } from "../rules/model";

export function checkinHandler(run: () => Promise<CheckinResult>): Record<string, Handler> {
  return {
    "check-in": async () => {
      const r = await run();
      if (r.reason) console.warn(`check-in: no-answer (${r.reason})`);
      return { type: "checkin", outcome: r.outcome, transcript: r.transcript };
    },
  };
}
