// Seeds the demo-shaped event log (P36 fixtures) into a household on the local Firestore
// emulator, so the hub's "While you were away" digest and Ask box can be checked live.
// Usage (emulators running, from web/):
//   node --experimental-strip-types scripts/seed-digest.mts --hid <ownerUid>
// Emulator only: it bypasses security rules, so it never touches a real project.
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";
import { demoEvents } from "../src/inference/text/fixtures.ts";

const args = process.argv.slice(2);
const hid = args[args.indexOf("--hid") + 1];
if (!args.includes("--hid") || !hid || hid.startsWith("--")) {
  console.error("Usage: seed-digest.mts --hid <ownerUid>");
  process.exit(2);
}

const env = await initializeTestEnvironment({
  projectId: "hearthguard-2026",
  firestore: { host: "127.0.0.1", port: 8080 },
});
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  for (const { id, ...e } of demoEvents(Date.now())) {
    await setDoc(doc(db, `households/${hid}/events/${id}`), e);
  }
});
await env.cleanup();
console.log(`Seeded ${demoEvents(Date.now()).length} demo events into households/${hid}/events`);
