// The hosted stream relay (P86, tools/stream-relay/). Kept apart from rtsp.ts so the source classes
// and their tests never import the Firebase app; rtsp.ts loads this module only for a public URL.
import { auth } from "../firebase/app";

/** Filled in once the relay VM exists (tools/stream-relay/deploy.sh prints it). Not a secret. */
const PRODUCTION_RELAY_URL = "https://35-226-141-37.sslip.io";

/** The relay's https origin; "" in local dev, where every stream URL uses the local go2rtc. */
export const STREAM_RELAY_URL: string = (
  import.meta.env.VITE_STREAM_RELAY_URL ?? (import.meta.env.PROD ? PRODUCTION_RELAY_URL : "")
)
  .trim()
  .replace(/\/+$/, "");

/** A fresh Firebase ID token for the relay, or null when nobody is signed in (demo guests count). */
export async function currentIdToken(): Promise<string | null> {
  const user = auth.currentUser;
  return user ? user.getIdToken() : null;
}
