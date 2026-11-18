import type { Firestore } from "firebase/firestore";
import type { Household } from "../../household/household";
import type { SourceManager } from "../../sources/manager";
import type { Source } from "../../rules/model";
import { firestoreSignaling, webrtcFactory, type SignalingStore, type WebRtcDeps } from "../../sources/webrtc";

type Opts = {
  db: Firestore;
  uid: string;
  /** Mirrors the router state; read at call time so a tab that lost the hub lock never answers a phone. */
  routerState: { readonly current: string };
  signaling?: (db: Firestore, hid: string, sourceId: string) => SignalingStore;
  createPeer?: (cfg: RTCConfiguration) => RTCPeerConnection;
};

export function phoneDeps(o: Opts): (doc: Source) => WebRtcDeps {
  const { db, uid, routerState, signaling = firestoreSignaling, createPeer = (c) => new RTCPeerConnection(c) } = o;
  return (doc) => ({
    signaling: signaling(db, uid, doc.id),
    createPeer,
    canAnswer: () => routerState.current !== "locked",
  });
}

export function registerPhoneSources(manager: Pick<SourceManager, "registerKind">, o: Opts): void {
  manager.registerKind("webrtc", webrtcFactory(phoneDeps(o)));
}

/** A guest (anonymous) household cannot pair a phone. */
export const canPairPhone = (h: Pick<Household, "anonymous">): boolean => !h.anonymous;
