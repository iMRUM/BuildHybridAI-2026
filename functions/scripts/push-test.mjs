#!/usr/bin/env node
// Writes a confirmed test event (and optionally a snapshot) in the same order as the real
// hub, so the onEventWritten function sends a push.
// Usage: node functions/scripts/push-test.mjs --hid <uid> [--sound-only] [--no-snapshot] [--emulator]
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const hidIdx = args.indexOf("--hid");
const hid = hidIdx >= 0 ? args[hidIdx + 1] : undefined;
if (!hid || hid.startsWith("--")) {
  console.error("Usage: push-test.mjs --hid <uid> [--sound-only] [--no-snapshot] [--emulator]");
  process.exit(2);
}
const soundOnly = flag("sound-only");
const withSnapshot = !soundOnly && !flag("no-snapshot");

if (flag("emulator")) {
  process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8180";
  process.env.FIREBASE_STORAGE_EMULATOR_HOST = "127.0.0.1:9289";
}

const { initializeApp } = await import("firebase-admin/app");
const { getFirestore, FieldValue } = await import("firebase-admin/firestore");
const { getStorage } = await import("firebase-admin/storage");

initializeApp({
  projectId: "hearthguard-2026",
  storageBucket: "hearthguard-2026.firebasestorage.app",
});

const ref = getFirestore().collection(`households/${hid}/events`).doc();

// Created as confirmed: the push fires now, before the snapshot upload (as with the real hub).
await ref.set({
  ruleId: "push-test",
  ruleName: "Test alert",
  ruleKind: "custom",
  severity: "critical",
  modality: "visual",
  sourceId: "push-test",
  sourceName: "Push test",
  room: "Kitchen",
  device: null,
  cloud: null,
  status: "confirmed",
  alertText: "Test alert from Hearthguard",
  actions: soundOnly
    ? [{ type: "sound", sound: "chime", on: "all" }]
    : [{ type: "push" }],
  unattended: null,
  snapshotPath: null,
  clipPath: null,
  createdAt: FieldValue.serverTimestamp(),
  ack: null,
  notifiedAt: null,
  escalatedAt: null,
});
const wrote = new Date().toISOString();

if (withSnapshot) {
  const path = `households/${hid}/events/${ref.id}/snapshot.jpg`;
  const data = await readFile(fileURLToPath(new URL("./test-snapshot.jpg", import.meta.url)));
  await getStorage().bucket().file(path).save(data, { contentType: "image/jpeg", resumable: false });
  await ref.update({ snapshotPath: path });
}

console.log(`event id: ${ref.id}`);
console.log(`written at: ${wrote}`);
console.log(`snapshot: ${withSnapshot ? "uploaded" : "none"}`);
