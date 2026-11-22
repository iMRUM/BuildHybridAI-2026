# Cloud verifier (`web/src/inference/cloud`)

The cloud half of hybrid inference (P06). It is pure: it calls Gemini through Firebase AI Logic (`ONLY_IN_CLOUD`) and returns results. It never writes Firestore. Design: `docs/superpowers/specs/2026-11-18-p06-cloud-verifier-and-audio-rules-design.md`.

## Use from the router (P08)

```ts
// web/src/inference/router/cloudCheck.ts (paths are relative to that file)
import { getAI, GoogleAIBackend } from "firebase/ai";
import { app, db } from "../../firebase/app";
import { recordCloudVerdict } from "../../rules/eventsRepo";
import { createCloudVerifier, decide, firebaseModelCall, loadCloudConfig, toCloudVerdict } from "../cloud";

const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
const verifier = createCloudVerifier({ call: firebaseModelCall(ai), config: await loadCloudConfig(app) });

const r = await verifier.verifyVisual({ rule, frames, device, room, sourceName, unattended });
const outcome = decide(r);
if (r.ok && outcome !== "undecided")
  await recordCloudVerdict(db, hid, eventId, toCloudVerdict(r), outcome, r.alertText || undefined);
```

- **Visual:** send 3–5 JPEG frames from the last few seconds. If you send more than 5, only the 5 most recent are kept, and 0 frames throws `RangeError`.
- **Audio:** send one ~5 s clip and every active audio rule on that mic (`classifyAudio`), which is one call. Chrome's `MediaRecorder` blob can be sent as-is: its `blob.type` (`audio/webm;codecs=opus`) works because the codec suffix is stripped before sending.
- **Model:** `firebaseModelCall` picks a thinking level the model accepts (MINIMAL for flash-lite, LOW otherwise) and retries once without one if the model rejects it.
- **`undecided`** (`ok: false`: `quota`, `timeout`, `unavailable` or `invalid_response`): **keep the device-only outcome for critical rules (fail open)** and log the reason. Never treat it as a cloud "no".
- `usage` (tokens) lets the router keep the per-household cap. For audio it is on the first result only.

## Prompt versions and Remote Config

- `cloud_model_name` picks the model. The fallback is `gemini-3.5-flash-lite`.
- `cloud_prompt_version` picks an entry in `CLOUD_PROMPTS`. An unknown version falls back to `LATEST_PROMPT_VERSION`.
- This number covers all cloud prompts. It is separate from each `BuiltinRule.promptVersion`, which is the on-device prompt.
- Never edit an old version. Add a new one, score it with `tools/harness`, then switch to it.
- Thresholds per rule live in `CLOUD_THRESHOLDS` (default 0.5).
