// Contract between the phone node and the hub for WebRTC signaling (P11).
export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

/** A JSON list of RTCIceServer (VITE_ICE_SERVERS), e.g. a dev TURN relay; public STUN otherwise. */
export function parseIceServers(raw: string | undefined): RTCIceServer[] {
  if (!raw?.trim()) return DEFAULT_ICE_SERVERS;
  try {
    const list: unknown = JSON.parse(raw);
    const ok = Array.isArray(list) && list.length > 0 && list.every((s) => typeof s?.urls === "string" || Array.isArray(s?.urls));
    return ok ? (list as RTCIceServer[]) : DEFAULT_ICE_SERVERS;
  } catch {
    return DEFAULT_ICE_SERVERS;
  }
}

export const ICE_SERVERS: RTCIceServer[] = parseIceServers(import.meta.env.VITE_ICE_SERVERS);

export type Camera = "front" | "rear";
export type Sdp = { type: "offer" | "answer"; sdp: string };
export type SessionDoc = {
  sessionId: string;
  offer: Sdp;
  answer: Sdp | null;
  nodeUid: string;
  camera: Camera;
  restart: number;
};
export type Cand = {
  sessionId: string;
  restart: number;
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
};
export type Side = "node" | "hub";

export interface SignalingStore {
  /** `onError`: the listener failed (e.g. permission-denied once the source is deleted) and is dead. */
  watchSession(cb: (s: SessionDoc | null) => void, onError?: (err: unknown) => void): () => void;
  /** Deletes old candidates of both sides, then writes a new current (answer null, restart 0). */
  startSession(s: Omit<SessionDoc, "answer" | "restart">): Promise<void>;
  /** Same session, new offer: answer -> null, restart -> given. No-op if current is another session. */
  restartSession(sessionId: string, offer: Sdp, restart: number, camera: Camera): Promise<void>;
  /** Transaction: writes the answer only if current.sessionId === sessionId, current.restart === restart and
   * current.answer is still null (first writer wins); returns whether it wrote. */
  setAnswer(sessionId: string, restart: number, answer: Sdp): Promise<boolean>;
  /** An empty `candidate` (end-of-candidates marker) is skipped: nothing is written. */
  addCandidate(side: Side, c: Cand): Promise<void>;
  /** Candidates written by `side` for this session (any restart), each delivered once. */
  watchCandidates(side: Side, sessionId: string, cb: (c: Cand) => void, onError?: (err: unknown) => void): () => void;
  /** Deletes current if it is still this session. */
  endSession(sessionId: string): Promise<void>;
}
