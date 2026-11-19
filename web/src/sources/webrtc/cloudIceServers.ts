// The app's ICE servers: the getIceServers callable (P27) behind makeIceServers. Kept apart from
// iceServers.ts so the session classes and their tests never import the Firebase app.
import { httpsCallable } from "firebase/functions";
import { functions } from "../../firebase/app";
import { makeIceServers, type IceServersFn } from "./iceServers";

type Result = { iceServers: RTCIceServer[]; expiresAt: number };
const call = httpsCallable<void, Result>(functions, "getIceServers");

export const cloudIceServers: IceServersFn = makeIceServers({
  override: import.meta.env.VITE_ICE_SERVERS,
  fetch: async () => (await call()).data,
});
