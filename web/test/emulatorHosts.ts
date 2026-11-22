// Emulator host/port from the env vars `firebase emulators:exec` sets.
function hostPort(envName: string, fallback: string): { host: string; port: number } {
  const raw = process.env[envName] ?? fallback;
  const i = raw.lastIndexOf(":");
  return { host: raw.slice(0, i), port: Number(raw.slice(i + 1)) };
}
export const firestoreHost = () => hostPort("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8080");
export const authHost = () => hostPort("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099");
export const storageHost = () => hostPort("FIREBASE_STORAGE_EMULATOR_HOST", "127.0.0.1:9199");
