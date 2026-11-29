// The real dependencies: Firebase AI Logic (on-device Nano, cloud verifier, cloud vision)
// and the Firestore repos for household `hid`.
import { getAI, GoogleAIBackend } from "firebase/ai";
import { uploadEventClip } from "../../alerts/clips";
import { uploadEventSnapshot } from "../../alerts/snapshots";
import { app, db, storage } from "../../firebase/app";
import { createEvent, failOpenEvent, recordCloudVerdict } from "../../rules/eventsRepo";
import { loadPresence, savePresence } from "../../rules/presenceRepo";
import { createCloudVerifier, firebaseModelCall, loadCloudConfig } from "../cloud";
import { browserKV } from "./cap";
import { createClipRecorder } from "./clipRecorder";
import { cloudVisionRunner, nanoAvailability, onDeviceRunner, onDeviceSceneRunner } from "./deviceModel";
import { createRouter, type Router } from "./router";
import { grabFrame } from "../../triggers/grabFrame";

export async function createFirebaseRouter(hid: string): Promise<Router> {
  const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
  const config = await loadCloudConfig(app);
  return createRouter({
    repos: {
      createEvent: (input) => createEvent(db, hid, input),
      recordCloudVerdict: (id, cloud, status, alertText) => recordCloudVerdict(db, hid, id, cloud, status, alertText),
      failOpenEvent: (id, alertText, stop) => failOpenEvent(db, hid, id, alertText, stop),
      savePresence: (docs) => savePresence(db, hid, docs),
      loadPresence: () => loadPresence(db, hid),
    },
    verifier: createCloudVerifier({ call: firebaseModelCall(ai), config }),
    device: onDeviceRunner(ai),
    scene: onDeviceSceneRunner(ai),
    grab: grabFrame,
    cloudVision: cloudVisionRunner(ai, () => config.modelName),
    availability: () => nanoAvailability(),
    kv: browserKV(),
    uploadSnapshot: (id, actions, blob) => uploadEventSnapshot({ db, storage }, hid, id, actions, blob),
    clips: createClipRecorder(),
    uploadClip: (id, actions, blob) => uploadEventClip({ db, storage }, hid, id, actions, blob),
  });
}
