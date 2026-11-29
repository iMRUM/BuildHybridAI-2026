import type { LiveSource } from "../../sources/types";
import { emptySnapshot, type ConfirmedEvent, type HubDecision, type HubRouter, type HubRouterSnapshot } from "./routerPort";

const FAKE = Symbol("fakeRouter");
const FAKE_SCENES = [
  { sourceName: "Kitchen cam", scene: "A mug on the kitchen counter" },
  { sourceName: "Living room cam", scene: "A cat asleep on the sofa" },
  { sourceName: "Hall cam", scene: "Shoes by the front door" },
];

/**
 * DEV ONLY (`?fakeRouter=1`): synthetic decisions so the layout can be checked
 * before P08 lands. The strip labels it "FAKE DATA". Never used in production.
 */
export function fakeRouter(opts: { tickMs?: number; now?: () => number } = {}): HubRouter & { emitConfirmed(e: ConfirmedEvent): void; muted: { sourceIds: string[]; untilMs: number }[] } {
  const now = opts.now ?? Date.now;
  const listeners = new Set<() => void>();
  const confirmed = new Set<(e: ConfirmedEvent) => void>();
  const muted: { sourceIds: string[]; untilMs: number }[] = [];
  const sources = new Map<string, LiveSource>();
  let n = 0;
  let scene = 0;
  let snap: HubRouterSnapshot = {
    ...emptySnapshot({ state: "available" }),
    connected: true,
    state: "running",
    device: { checks: 0, matches: 0, failures: 0, dropped: 0, latency: { last: null, median: 5400, p95: 9100 } },
  };

  const tick = () => {
    for (const [id, s] of sources) {
      n++;
      const cloud = n % 7 === 0;
      const latencyMs = cloud ? 1800 : 5000 + (n % 5) * 200;
      const d: HubDecision = {
        at: now(),
        where: cloud ? "cloud" : "device",
        kind: cloud ? "confirm" : "frame-check",
        sourceId: id,
        sourceName: s.name,
        room: s.room,
        ruleIds: [],
        outcome: cloud ? "dismissed" : "no-match",
        latencyMs,
        framesSent: cloud ? 5 : 0,
      };
      snap = {
        ...snap,
        device: cloud ? snap.device : { ...snap.device, checks: snap.device.checks + 1, latency: { ...snap.device.latency, last: latencyMs } },
        cloud: cloud
          ? { ...snap.cloud, confirmations: snap.cloud.confirmations + 1, dismissed: snap.cloud.dismissed + 1, latency: { last: 1800, median: 1800, p95: 2400 } }
          : snap.cloud,
        framesUploaded: cloud ? { ...snap.framesUploaded, confirm: snap.framesUploaded.confirm + 5 } : snap.framesUploaded,
        recent: [d, ...snap.recent].slice(0, 200),
      };
    }
    if (sources.size) listeners.forEach((l) => l());
  };
  const timer = setInterval(tick, opts.tickMs ?? 3000);

  const r: HubRouter & { [FAKE]: true; emitConfirmed(e: ConfirmedEvent): void; muted: typeof muted } = {
    muted,
    emitConfirmed: (e) => confirmed.forEach((cb) => cb(e)),
    onConfirmed(cb) {
      confirmed.add(cb);
      return () => void confirmed.delete(cb);
    },
    muteAudio: (sourceIds, untilMs) => void muted.push({ sourceIds, untilMs }),
    describeScene: async () => FAKE_SCENES[scene++ % FAKE_SCENES.length],
    [FAKE]: true,
    snapshot: () => snap,
    subscribe(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    attach: (id, _p, s) => void sources.set(id, s),
    detach: (id) => void sources.delete(id),
    stop() {
      clearInterval(timer);
      listeners.clear();
      confirmed.clear();
    },
  };
  return r;
}

export function isFake(r: HubRouter): boolean {
  return FAKE in r;
}
