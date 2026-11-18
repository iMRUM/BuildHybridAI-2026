import {
  addDoc,
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import type { Cand, Side, SignalingStore } from "./signaling";

const SIDES: Side[] = ["node", "hub"];
const BATCH = 400; // Firestore batches hold at most 500 writes

export function firestoreSignaling(db: Firestore, hid: string, sourceId: string): SignalingStore {
  const base = `households/${hid}/sources/${sourceId}`;
  const currentRef = doc(db, `${base}/session/current`);
  const candCol = (side: Side) => collection(db, `${base}/${side}Candidates`);

  async function clearCandidates(): Promise<void> {
    for (const side of SIDES) {
      const snap = await getDocs(candCol(side));
      for (let i = 0; i < snap.docs.length; i += BATCH) {
        const batch = writeBatch(db);
        for (const d of snap.docs.slice(i, i + BATCH)) batch.delete(d.ref);
        await batch.commit();
      }
    }
  }

  return {
    watchSession(cb) {
      return onSnapshot(currentRef, (snap) => {
        const v = snap.data();
        cb(
          v
            ? {
                sessionId: v.sessionId,
                offer: v.offer,
                answer: v.answer ?? null,
                nodeUid: v.nodeUid,
                camera: v.camera,
                restart: v.restart,
              }
            : null,
        );
      });
    },

    async startSession(s) {
      // Candidates go first: watchers filter by sessionId so the removals are invisible to
      // them, and the new session's candidates only start once current exists.
      await clearCandidates();
      await setDoc(currentRef, {
        sessionId: s.sessionId,
        offer: s.offer,
        answer: null,
        nodeUid: s.nodeUid,
        camera: s.camera,
        restart: 0,
        updatedAt: serverTimestamp(),
      });
    },

    async restartSession(sessionId, offer, restart, camera) {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(currentRef);
        if (snap.data()?.sessionId !== sessionId) return;
        tx.update(currentRef, { offer, answer: null, restart, camera, updatedAt: serverTimestamp() });
      });
    },

    async setAnswer(sessionId, restart, answer) {
      return runTransaction(db, async (tx) => {
        const v = (await tx.get(currentRef)).data();
        if (!v || v.sessionId !== sessionId || v.restart !== restart || v.answer != null) return false;
        tx.update(currentRef, { answer, updatedAt: serverTimestamp() });
        return true;
      });
    },

    async addCandidate(side, c) {
      if (c.candidate === "") return; // end-of-candidates marker; the rules need a non-empty string
      await addDoc(candCol(side), {
        sessionId: c.sessionId,
        restart: c.restart,
        candidate: c.candidate,
        sdpMid: c.sdpMid,
        sdpMLineIndex: c.sdpMLineIndex,
        createdAt: serverTimestamp(),
      });
    },

    watchCandidates(side, sessionId, cb) {
      return onSnapshot(query(candCol(side), where("sessionId", "==", sessionId)), (snap) => {
        for (const ch of snap.docChanges()) {
          if (ch.type !== "added") continue;
          const v = ch.doc.data();
          const c: Cand = {
            sessionId: v.sessionId,
            restart: v.restart,
            candidate: v.candidate,
            sdpMid: v.sdpMid ?? null,
            sdpMLineIndex: v.sdpMLineIndex ?? null,
          };
          cb(c);
        }
      });
    },

    async endSession(sessionId) {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(currentRef);
        if (snap.data()?.sessionId === sessionId) tx.delete(currentRef);
      });
    },
  };
}
