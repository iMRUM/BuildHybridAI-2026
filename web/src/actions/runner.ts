// Performs a confirmed event's sound and siren actions, on the hub tab or on phone nodes.
import type { ConfirmedEvent } from "../inference/router/router";
import type { Action } from "../rules/model";
import type { Reply } from "../sources/webrtc/commands";
import type { SoundPlayer, SoundRef } from "./player";

export const SIREN_MAX_MS = 180_000;
export const MUTE_TAIL_MS = 2_000;
/** Mute held while a sound's length is still unknown (before decode / before the phone replies). */
const PENDING_MUTE_MS = 10_000;
const LOG_MAX = 100;
const HUB = "Hub";

export type PhoneTarget = {
  id: string;
  name: string;
  send(cmd: { type: string; [k: string]: unknown }, opts?: { timeoutMs?: number }): Promise<Reply>;
};
export type ActionResult = "played" | "skipped" | "blocked" | "offline" | "error";
export type ActionLogEntry = {
  at: number;
  eventId: string;
  ruleName: string;
  sound: string;
  device: string;
  result: ActionResult;
  reason?: string;
};

type Timer = unknown;
export type RunnerDeps = {
  player: SoundPlayer;
  resolve: (id: string) => Promise<SoundRef>;
  phones: () => PhoneTarget[];
  /** The hub's own `local` and `file` sources, which hear the hub's speakers. */
  hubSourceIds: () => string[];
  mute: (sourceIds: string[], untilMs: number) => void;
  toPhoneUrl: (url: string) => string;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => Timer;
  clearTimer?: (t: Timer) => void;
  sendTimeoutMs?: number;
};

export type ActionRunner = {
  handle(e: ConfirmedEvent): Promise<void>;
  stopSiren(): void;
  ack(eventId: string): void;
  siren(): { eventIds: string[]; until: number } | null;
  log(): ActionLogEntry[];
  subscribe(cb: () => void): () => void;
  dispose(): void;
};

type Outcome = { result: ActionResult; reason?: string };
type SirenState = {
  eventIds: string[];
  until: number;
  timer: Timer;
  ref: SoundRef | null;
  playing: boolean;
  starting: boolean;
  ctx: { eventId: string; ruleName: string };
};

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function createActionRunner(deps: RunnerDeps): ActionRunner {
  const now = deps.now ?? Date.now;
  const setTimer = deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((t: Timer) => clearTimeout(t as ReturnType<typeof setTimeout>));
  const sendTimeoutMs = deps.sendTimeoutMs ?? 5_000;

  let entries: ActionLogEntry[] = [];
  let siren: SirenState | null = null;
  /** End of the latest hub sound that actually played, so a later failure can't cut its mute short. */
  let hubPlayedUntil = 0;
  /** Same, per phone: the router overwrites mutes, so every phone mute is floored by this. */
  const phonePlayedUntil = new Map<string, number>();
  let disposed = false;
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const cb of listeners) {
      try {
        cb();
      } catch {
        // a listener's failure is not ours
      }
    }
  };

  const record = (ctx: { eventId: string; ruleName: string }, sound: string, device: string, o: Outcome) => {
    const entry: ActionLogEntry = { at: now(), eventId: ctx.eventId, ruleName: ctx.ruleName, sound, device, result: o.result };
    if (o.reason !== undefined) entry.reason = o.reason;
    entries = [entry, ...entries].slice(0, LOG_MAX);
    notify();
  };

  const safeMute = (ids: string[], until: number) => {
    try {
      deps.mute(ids, until);
    } catch {
      // muting is best effort
    }
  };

  /** Hub mutes never drop below a sound that is still playing or the active siren. */
  const muteHub = (until: number) => {
    let ids: string[];
    try {
      ids = deps.hubSourceIds();
    } catch {
      return;
    }
    const floor = Math.max(hubPlayedUntil, siren ? siren.until + MUTE_TAIL_MS : 0);
    safeMute(ids, Math.max(until, floor));
  };

  /** A phone's mute never drops below a sound it is still playing (plus the tail). */
  const mutePhone = (id: string, until: number) => safeMute([id], Math.max(until, phonePlayedUntil.get(id) ?? 0));

  async function playOnHub(sound: string): Promise<Outcome> {
    try {
      const ref = await deps.resolve(sound);
      muteHub(now() + PENDING_MUTE_MS);
      const r = await deps.player.play(ref, {});
      if (r.result === "played") {
        hubPlayedUntil = Math.max(hubPlayedUntil, now() + r.durationMs + MUTE_TAIL_MS);
        muteHub(now() + r.durationMs + MUTE_TAIL_MS);
        return { result: "played" };
      }
      muteHub(now());
      return { result: r.result };
    } catch (e) {
      muteHub(now());
      return { result: "error", reason: errMsg(e) };
    }
  }

  function sendWithTimeout(p: PhoneTarget, cmd: { type: string; [k: string]: unknown }): Promise<Reply> {
    return new Promise<Reply>((resolve, reject) => {
      const t = setTimer(() => reject(new Error("command timed out")), sendTimeoutMs);
      let sent: Promise<Reply>;
      try {
        sent = p.send(cmd);
      } catch (e) {
        sent = Promise.reject(e);
      }
      sent.then(
        (r) => {
          clearTimer(t);
          resolve(r);
        },
        (e) => {
          clearTimer(t);
          reject(e);
        },
      );
    });
  }

  async function playOnPhone(p: PhoneTarget, sound: string): Promise<Outcome> {
    try {
      const ref = await deps.resolve(sound);
      const url = deps.toPhoneUrl(ref.url);
      mutePhone(p.id, now() + PENDING_MUTE_MS);
      let reply: Reply;
      try {
        reply = await sendWithTimeout(p, { type: "play-sound", sound, url });
      } catch (e) {
        mutePhone(p.id, now());
        const m = errMsg(e);
        if (m === "channel closed") return { result: "offline" };
        if (/timed out/.test(m)) return { result: "error", reason: "timed out" };
        return { result: "error", reason: m };
      }
      if (reply.type === "played") {
        const d = typeof reply.durationMs === "number" && reply.durationMs >= 0 ? reply.durationMs : 0;
        const end = now() + d + MUTE_TAIL_MS;
        phonePlayedUntil.set(p.id, Math.max(phonePlayedUntil.get(p.id) ?? 0, end));
        mutePhone(p.id, end);
        return { result: "played" };
      }
      mutePhone(p.id, now());
      if (reply.type === "skipped" || reply.type === "blocked") return { result: reply.type };
      const reason = typeof reply.reason === "string" ? reply.reason : `unexpected reply ${reply.type}`;
      return { result: "error", reason };
    } catch (e) {
      return { result: "error", reason: errMsg(e) };
    }
  }

  // ---- siren ----

  function endSiren(): void {
    const s = siren;
    if (!s) return;
    siren = null;
    clearTimer(s.timer);
    try {
      deps.player.stop(s.ref?.id ?? "siren");
    } catch {
      // already stopped
    }
    muteHub(now() + MUTE_TAIL_MS);
    notify();
  }

  function armSirenTimer(s: SirenState): void {
    clearTimer(s.timer);
    s.timer = setTimer(() => {
      if (siren === s) endSiren();
    }, Math.max(0, s.until - now()));
  }

  /** Starts the siren sound if it isn't already sounding; logs the outcome. */
  async function sound(s: SirenState): Promise<void> {
    if (s.playing || s.starting) return;
    s.starting = true;
    let o: Outcome;
    try {
      s.ref ??= await deps.resolve("siren");
      if (siren !== s) return;
      // Loop with no maxMs: the runner owns `until`, so extensions need no restart.
      const r = await deps.player.play(s.ref, { loop: true });
      if (siren !== s) {
        if (r.result === "played") deps.player.stop(s.ref.id);
        return;
      }
      if (r.result === "played") s.playing = true;
      o = { result: r.result };
    } catch (e) {
      o = { result: "error", reason: errMsg(e) };
    } finally {
      s.starting = false;
    }
    if (siren === s) record(s.ctx, "siren", HUB, o);
  }

  async function startSiren(e: ConfirmedEvent): Promise<void> {
    const ctx = { eventId: e.eventId, ruleName: e.rule.name };
    if (siren) {
      if (!siren.eventIds.includes(e.eventId)) siren.eventIds.push(e.eventId);
      siren.until = now() + SIREN_MAX_MS;
      armSirenTimer(siren);
      muteHub(siren.until + MUTE_TAIL_MS);
      notify();
      record(ctx, "siren", HUB, { result: "skipped", reason: "siren already sounding; extended" });
      return;
    }
    const s: SirenState = {
      eventIds: [e.eventId],
      until: now() + SIREN_MAX_MS,
      timer: undefined,
      ref: null,
      playing: false,
      starting: false,
      ctx,
    };
    siren = s;
    armSirenTimer(s);
    muteHub(s.until + MUTE_TAIL_MS);
    notify();
    await sound(s);
  }

  const offState = deps.player.onState((state) => {
    if (state === "on" && siren && !disposed) void sound(siren);
  });

  // ---- actions ----

  function runAction(e: ConfirmedEvent, a: Action): Promise<void>[] {
    const ctx = { eventId: e.eventId, ruleName: e.rule.name };
    if (a.type === "siren") return [startSiren(e)];
    if (a.type !== "sound") return [];
    const hub = async () => record(ctx, a.sound, HUB, await playOnHub(a.sound));
    const toPhone = async (p: PhoneTarget) => record(ctx, a.sound, p.name, await playOnPhone(p, a.sound));
    const phones = () => {
      try {
        return deps.phones();
      } catch {
        return [];
      }
    };
    if (a.on === "hub") return [hub()];
    if (a.on === "all") return [hub(), ...phones().map(toPhone)];
    // detecting
    if (e.source.kind !== "webrtc") return [hub()];
    const p = phones().find((x) => x.id === e.source.id);
    if (!p) {
      record(ctx, a.sound, e.source.name, { result: "offline" });
      return [];
    }
    return [toPhone(p)];
  }

  return {
    async handle(e) {
      if (disposed) return;
      try {
        const tasks = (e.rule.actions ?? []).flatMap((a) => runAction(e, a));
        await Promise.allSettled(tasks);
      } catch {
        // nothing in handle may throw
      }
    },
    stopSiren: endSiren,
    ack(eventId) {
      // The siren keeps sounding while any event it covers is still unacknowledged.
      if (!siren?.eventIds.includes(eventId)) return;
      siren.eventIds = siren.eventIds.filter((id) => id !== eventId);
      if (siren.eventIds.length === 0) endSiren();
      else notify();
    },
    siren: () => (siren ? { eventIds: [...siren.eventIds], until: siren.until } : null),
    log: () => [...entries],
    subscribe(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    dispose() {
      disposed = true;
      offState();
      if (siren) {
        clearTimer(siren.timer);
        try {
          deps.player.stop(siren.ref?.id ?? "siren");
        } catch {
          // already stopped
        }
        siren = null;
      }
      listeners.clear();
    },
  };
}
