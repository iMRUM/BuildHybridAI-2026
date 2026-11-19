// The app's ICE servers: the getIceServers callable (P27) behind makeIceServers. Kept apart from
// iceServers.ts so the session classes and their tests never import the Firebase app. The callable is
// built on first use, so importing this module touches nothing.
import { httpsCallable } from "firebase/functions";
import { functions } from "../../firebase/app";
import { makeIceServers, type IceServersFn } from "./iceServers";

type Result = { iceServers: RTCIceServer[]; expiresAt: number };

export const cloudIceServers: IceServersFn = makeIceServers({
  override: import.meta.env.VITE_ICE_SERVERS,
  fetch: async () => (await httpsCallable<void, Result>(functions, "getIceServers")()).data,
});
