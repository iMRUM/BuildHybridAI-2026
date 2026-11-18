// In-memory SignalingStore; one instance is shared by the node and the hub under test.
import type { Cand, SessionDoc, SignalingStore, Side } from "./signaling";

export function createFakeSignaling(): {
  store: SignalingStore;
  current(): SessionDoc | null;
  candidates(side: Side): Cand[];
} {
  let cur: SessionDoc | null = null;
  const cands: Record<Side, Cand[]> = { node: [], hub: [] };
  const sessionWatchers = new Set<(s: SessionDoc | null) => void>();
  const candWatchers = new Set<{ side: Side; sessionId: string; cb: (c: Cand) => void }>();
  const emitSession = () => {
    // Snapshot, but skip a watcher that an earlier one unsubscribed during this emit.
    for (const cb of [...sessionWatchers]) if (sessionWatchers.has(cb)) cb(cur && structuredClone(cur));
  };

  const store: SignalingStore = {
    watchSession(cb) {
      sessionWatchers.add(cb);
      cb(cur && structuredClone(cur));
      return () => void sessionWatchers.delete(cb);
    },
    async startSession(s) {
      cands.node = [];
      cands.hub = [];
      cur = { ...structuredClone(s), answer: null, restart: 0 };
      emitSession();
    },
    async restartSession(sessionId, offer, restart, camera) {
      if (cur?.sessionId !== sessionId) return;
      cur = { ...cur, offer: structuredClone(offer), answer: null, restart, camera };
      emitSession();
    },
    async setAnswer(sessionId, restart, answer) {
      if (!cur || cur.sessionId !== sessionId || cur.restart !== restart || cur.answer !== null) return false;
      cur = { ...cur, answer: structuredClone(answer) };
      emitSession();
      return true;
    },
    async addCandidate(side, c) {
      if (c.candidate === "") return;
      cands[side].push(structuredClone(c));
      for (const w of [...candWatchers]) {
        if (candWatchers.has(w) && w.side === side && w.sessionId === c.sessionId) w.cb(structuredClone(c));
      }
    },
    watchCandidates(side, sessionId, cb) {
      const w = { side, sessionId, cb };
      candWatchers.add(w);
      for (const c of cands[side]) if (c.sessionId === sessionId) cb(structuredClone(c));
      return () => void candWatchers.delete(w);
    },
    async endSession(sessionId) {
      if (cur?.sessionId !== sessionId) return;
      cur = null;
      emitSession();
    },
  };
  return {
    store,
    current: () => cur && structuredClone(cur),
    candidates: (side) => structuredClone(cands[side]),
  };
}
