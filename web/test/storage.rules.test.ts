// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { firestoreHost, storageHost } from "./emulatorHosts";
import { deleteObject, getBytes, ref, uploadBytes } from "firebase/storage";

let env: RulesTestEnvironment;
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "hearthguard-2026",
    firestore: { rules: read("../../firestore.rules"), ...firestoreHost() },
    storage: { rules: read("../../storage.rules"), ...storageHost() },
  });
});
afterAll(async () => env?.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    // env.clearStorage() only deletes root-level objects, so remove ours by path.
    for (const e of ["ePush", "eSound", "eEsc"]) {
      for (const f of ["snapshot.jpg", "snapshot.png", "clip.webm"]) {
        await deleteObject(ref(ctx.storage(), path(e, f))).catch((err) => {
          if (err?.code !== "storage/object-not-found") throw err;
        });
      }
    }
    for (const s of ["s1", "s2"]) {
      await deleteObject(ref(ctx.storage(), soundPath(s))).catch((err) => {
        if (err?.code !== "storage/object-not-found") throw err;
      });
    }
    const db = ctx.firestore();
    await db.doc("households/alice").set({ members: { alice: "primary", bob: "secondary" } });
    await db.doc("households/alice/events/ePush").set({ actions: [{ type: "push" }] });
    await db.doc("households/alice/events/eSound").set({
      actions: [{ type: "sound", sound: "bark", on: "detecting" }],
    });
    await db.doc("households/alice/events/eEsc").set({ actions: [{ type: "escalate" }] });
  });
});

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
const meta = { contentType: "image/jpeg" };
const st = (uid: string) => env.authenticatedContext(uid).storage();
const soundPath = (s: string) => `households/alice/sounds/${s}`;
const path = (e: string, f = "snapshot.jpg") => `households/alice/events/${e}/${f}`;

describe("snapshot storage rules", () => {
  it("lets a primary upload a snapshot for a push event", async () => {
    await assertSucceeds(uploadBytes(ref(st("alice"), path("ePush")), jpeg, meta));
    await assertSucceeds(uploadBytes(ref(st("alice"), path("eEsc")), jpeg, meta));
  });

  it("lets a primary upload a png snapshot", async () => {
    await assertSucceeds(
      uploadBytes(ref(st("alice"), path("ePush", "snapshot.png")), jpeg, {
        contentType: "image/png",
      }),
    );
  });

  it("refuses a snapshot for a sound-only event", async () => {
    await assertFails(uploadBytes(ref(st("alice"), path("eSound")), jpeg, meta));
  });

  it("refuses a snapshot for a missing event", async () => {
    await assertFails(uploadBytes(ref(st("alice"), path("eNope")), jpeg, meta));
  });

  it("refuses secondaries and non-members writing", async () => {
    await assertFails(uploadBytes(ref(st("bob"), path("ePush")), jpeg, meta));
    await assertFails(uploadBytes(ref(st("carol"), path("ePush")), jpeg, meta));
  });

  it("refuses wrong names, types and sizes", async () => {
    const a = st("alice");
    await assertFails(uploadBytes(ref(a, path("ePush", "clip.webm")), jpeg, meta));
    await assertFails(uploadBytes(ref(a, path("ePush", "other.jpg")), jpeg, meta));
    await assertFails(uploadBytes(ref(a, path("ePush")), jpeg, { contentType: "text/plain" }));
    await assertFails(
      uploadBytes(ref(a, path("ePush")), new Uint8Array(2 * 1024 * 1024 + 1), meta),
    );
  });

  it("enforces the 2 MiB size boundary", async () => {
    const a = st("alice");
    await assertFails(uploadBytes(ref(a, path("ePush")), new Uint8Array(2 * 1024 * 1024), meta));
    await assertSucceeds(
      uploadBytes(ref(a, path("ePush")), new Uint8Array(2 * 1024 * 1024 - 1), meta),
    );
  });

  it("refuses overwrite and delete", async () => {
    const r = ref(st("alice"), path("ePush"));
    await assertSucceeds(uploadBytes(r, jpeg, meta));
    await assertFails(uploadBytes(r, jpeg, meta));
    await assertFails(deleteObject(r));
  });

  it("lets members read, not others", async () => {
    await assertSucceeds(uploadBytes(ref(st("alice"), path("ePush")), jpeg, meta));
    await assertSucceeds(getBytes(ref(st("bob"), path("ePush"))));
    await assertFails(getBytes(ref(st("carol"), path("ePush"))));
  });
});

describe("sound storage rules", () => {
  const audio = new Uint8Array(10);
  const am = { contentType: "audio/mpeg" };

  it("lets a primary upload audio", async () => {
    await assertSucceeds(uploadBytes(ref(st("alice"), soundPath("s1")), audio, am));
  });

  it("refuses secondaries and non-members", async () => {
    await assertFails(uploadBytes(ref(st("bob"), soundPath("s1")), audio, am));
    await assertFails(uploadBytes(ref(st("carol"), soundPath("s1")), audio, am));
  });

  it("refuses wrong types and sizes", async () => {
    const a = st("alice");
    await assertFails(uploadBytes(ref(a, soundPath("s1")), audio, { contentType: "image/png" }));
    await assertFails(uploadBytes(ref(a, soundPath("s1")), new Uint8Array(1048576), am));
    await assertSucceeds(uploadBytes(ref(a, soundPath("s2")), new Uint8Array(1048575), am));
  });

  it("refuses overwrite, allows primary delete", async () => {
    const r = ref(st("alice"), soundPath("s1"));
    await assertSucceeds(uploadBytes(r, audio, am));
    await assertFails(uploadBytes(r, audio, am));
    await assertSucceeds(deleteObject(r));
  });

  it("refuses a secondary delete", async () => {
    await assertSucceeds(uploadBytes(ref(st("alice"), soundPath("s1")), audio, am));
    await assertFails(deleteObject(ref(st("bob"), soundPath("s1"))));
  });

  it("lets members read, not others", async () => {
    await assertSucceeds(uploadBytes(ref(st("alice"), soundPath("s1")), audio, am));
    await assertSucceeds(getBytes(ref(st("bob"), soundPath("s1"))));
    await assertFails(getBytes(ref(st("carol"), soundPath("s1"))));
  });
});

describe("clip storage rules (P26)", () => {
  const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]);
  const vmeta = { contentType: "video/webm" };
  const clip = (e: string) => path(e, "clip.webm");

  it("lets a primary upload a clip for an escalate event", async () => {
    await assertSucceeds(uploadBytes(ref(st("alice"), clip("eEsc")), webm, vmeta));
  });

  it("accepts a codecs suffix on the content type", async () => {
    await assertSucceeds(uploadBytes(ref(st("alice"), clip("eEsc")), webm, { contentType: "video/webm;codecs=vp8" }));
  });

  it("refuses a clip for push-only and sound-only events", async () => {
    await assertFails(uploadBytes(ref(st("alice"), clip("ePush")), webm, vmeta));
    await assertFails(uploadBytes(ref(st("alice"), clip("eSound")), webm, vmeta));
  });

  it("refuses a second write of the clip", async () => {
    const r = ref(st("alice"), clip("eEsc"));
    await assertSucceeds(uploadBytes(r, webm, vmeta));
    await assertFails(uploadBytes(r, webm, vmeta));
  });

  it("refuses secondaries and non-members writing", async () => {
    await assertFails(uploadBytes(ref(st("bob"), clip("eEsc")), webm, vmeta));
    await assertFails(uploadBytes(ref(st("carol"), clip("eEsc")), webm, vmeta));
  });

  it("refuses wrong types, names and sizes", async () => {
    const a = st("alice");
    await assertFails(uploadBytes(ref(a, clip("eEsc")), webm, { contentType: "image/jpeg" }));
    await assertFails(uploadBytes(ref(a, path("eEsc", "clip.mp4")), webm, { contentType: "video/mp4" }));
    await assertFails(uploadBytes(ref(a, clip("eEsc")), new Uint8Array(5 * 1024 * 1024), vmeta));
  });

  it("lets members read the clip", async () => {
    await assertSucceeds(uploadBytes(ref(st("alice"), clip("eEsc")), webm, vmeta));
    await assertSucceeds(getBytes(ref(st("bob"), clip("eEsc"))));
    await assertFails(getBytes(ref(st("carol"), clip("eEsc"))));
  });
});

describe("demo clips (P84)", () => {
  const demo = "demo-clips/fire/candle-curtain-84.mp4";
  const bytes = new Uint8Array([0, 0, 0, 0x18]);
  const mp4 = { contentType: "video/mp4" };
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await uploadBytes(ref(ctx.storage(), demo), bytes, mp4);
    });
  });

  it("anyone, signed in or not, can read a demo clip", async () => {
    await assertSucceeds(getBytes(ref(env.unauthenticatedContext().storage(), demo)));
    await assertSucceeds(getBytes(ref(st("carol"), demo)));
  });

  it("no client can write or delete demo clips (only the Pi's server credential)", async () => {
    await assertFails(uploadBytes(ref(st("alice"), "demo-clips/fire/x.mp4"), bytes, mp4));
    await assertFails(uploadBytes(ref(env.unauthenticatedContext().storage(), "demo-clips/manifest.json"), bytes, { contentType: "application/json" }));
    await assertFails(deleteObject(ref(st("alice"), demo)));
  });
});
