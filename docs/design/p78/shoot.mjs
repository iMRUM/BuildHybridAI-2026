// P78 screenshots: every screen the owner reviews (before/ from the old UI, after/ from the new one). Phone screens at Pixel 7a size (412×915, light and dark),
// the hub dark at 1920×1080, with an empty hub and a hub with two video sources and events.
//   PW_DIR=<dir with node_modules/playwright> node docs/design/p78/shoot.mjs <out dir> [only-prefix]
// Needs: emulators (auth, firestore, storage) on 9099/8080/9199 and vite on 127.0.0.1:5173.
// Based on docs/design/p43/shoot.mjs.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const require = createRequire(`${process.env.PW_DIR}/`);
const { chromium } = require("playwright");
const OUT = process.argv[2] ?? "docs/design/p78/before";
const ONLY = process.argv[3] ?? "";
const BASE = "http://127.0.0.1:5173";
const FS = "http://127.0.0.1:8080/v1/projects/hearthguard-2026/databases/(default)/documents";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: `${homedir()}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`,
  args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});

const value = (v) =>
  v === null ? { nullValue: null }
  : v instanceof Date ? { timestampValue: v.toISOString() }
  : typeof v === "string" ? { stringValue: v }
  : typeof v === "boolean" ? { booleanValue: v }
  : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : Array.isArray(v) ? { arrayValue: { values: v.map(value) } }
  : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, value(x)])) } };

async function seed(path, doc) {
  const r = await fetch(`${FS}/${path}`, {
    method: "PATCH",
    headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, value(v)])) }),
  });
  if (!r.ok) throw new Error(`seed ${path}: ${r.status} ${await r.text()}`);
}

const uidOf = (page) =>
  page.evaluate(
    () =>
      new Promise((res) => {
        const open = indexedDB.open("firebaseLocalStorageDb");
        open.onsuccess = () => {
          const tx = open.result.transaction("firebaseLocalStorage", "readonly");
          const all = tx.objectStore("firebaseLocalStorage").getAll();
          all.onsuccess = () => res(all.result.find((x) => x.value?.uid)?.value.uid ?? null);
        };
        open.onerror = () => res(null);
      }),
  );

async function guest(page) {
  await page.goto(`${BASE}/signin`);
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/signin"), { timeout: 15000 });
  for (let i = 0; i < 30; i++) {
    const uid = await uidOf(page);
    if (uid) return uid;
    await page.waitForTimeout(200);
  }
  throw new Error("no guest uid");
}

const shot = async (page, name, opts = {}) => {
  await page.waitForTimeout(opts.wait ?? 800);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: opts.full ?? false });
  console.log("wrote", `${OUT}/${name}.png`);
};
const step = async (name, fn) => {
  if (ONLY && !name.startsWith(ONLY)) return;
  try { await fn(); } catch (e) { console.error(`FAILED ${name}: ${e.message.split("\n")[0]}`); }
};

const fireEvent = (createdAt) => ({
  ruleId: "unattended-fire", ruleName: "Unattended fire", ruleKind: "builtin", severity: "critical",
  modality: "visual", sourceId: "s1", sourceName: "Kitchen cam", room: "Kitchen",
  device: { match: true, confidence: 0.91, personPresent: false, note: "", latencyMs: 1400 },
  cloud: { match: true, confidence: 0.93, note: "", latencyMs: 3100 },
  status: "confirmed", alertText: "Smoke rising from a pan on the stove, nobody in the kitchen.",
  actions: [{ type: "push" }, { type: "escalate" }], unattended: true, snapshotPath: null, clipPath: null,
  createdAt, ack: null, notifiedAt: createdAt, escalatedAt: null,
});
const warnEvent = (createdAt) => ({
  ...fireEvent(createdAt), ruleId: "c-cat", ruleName: "Cat on the counter", ruleKind: "custom", severity: "warning",
  alertText: "A cat is on the kitchen counter.", actions: [{ type: "sound", sound: "bark", on: "detecting" }],
  cloud: null, unattended: false,
});
const babyEvent = (createdAt) => ({
  ...fireEvent(createdAt), ruleId: "baby-crying", ruleName: "Baby crying", severity: "warning", modality: "audio",
  sourceName: "Nursery mic", room: "Nursery", alertText: "A baby is crying in the nursery.",
  device: null, cloud: { match: true, confidence: 0.88, note: "", latencyMs: 2600 }, unattended: false,
  actions: [{ type: "push" }], ack: { by: "Guest", at: createdAt, kind: "false_alarm" },
});

// Phone screens, light and dark
for (const scheme of ["light", "dark"]) {
  if (ONLY && !["signin", "modes", "alerts", "alert", "household", "node", "join"].some((p) => p.startsWith(ONLY) || ONLY.startsWith(p))) break;
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, colorScheme: scheme, isMobile: true, hasTouch: true });
  // A Pixel's Chrome says it is mobile; headless Chrome doesn't, so the mode picker would show the laptop view.
  await ctx.addInitScript(() => Object.defineProperty(navigator, "userAgentData", { get: () => ({ mobile: true }) }));
  const page = await ctx.newPage();
  await step("signin", async () => { await page.goto(`${BASE}/signin`); await shot(page, `signin-${scheme}`); });
  const uid = await guest(page);
  await step("modes", async () => { await page.goto(`${BASE}/`); await shot(page, `modes-${scheme}`); await shot(page, `modes-${scheme}-full`, { full: true }); });
  await step("alerts-empty", async () => {
    await page.goto(`${BASE}/alerts`);
    await page.getByText("No alerts yet.").waitFor({ timeout: 15000 });
    await shot(page, `alerts-empty-${scheme}`);
  });
  const now = Date.now();
  await seed(`households/${uid}/events/e1`, fireEvent(new Date(now - 20_000)));
  await seed(`households/${uid}/events/e2`, warnEvent(new Date(now - 600_000)));
  await seed(`households/${uid}/events/e3`, babyEvent(new Date(now - 3_600_000)));
  await step("alerts-feed", async () => {
    await page.goto(`${BASE}/alerts`);
    await page.getByText("Cat on the counter").first().waitFor({ timeout: 15000 });
    await shot(page, `alerts-feed-${scheme}`, { full: true });
  });
  await step("alert-detail", async () => {
    await page.goto(`${BASE}/alerts/${uid}/e1`);
    await page.getByRole("button", { name: "Seen it" }).waitFor({ timeout: 15000 });
    await shot(page, `alert-detail-${scheme}`, { full: true });
    await page.goto(`${BASE}/alerts/${uid}/e2`);
    await shot(page, `alert-detail-warn-${scheme}`, { full: true });
  });
  await step("household", async () => { await page.goto(`${BASE}/household`); await page.waitForTimeout(2500); await shot(page, `household-${scheme}`, { full: true }); });
  await step("node", async () => { await page.goto(`${BASE}/node`); await shot(page, `node-${scheme}`, { wait: 2500 }); });
  await step("join", async () => { await page.goto(`${BASE}/join/nobody/none`); await shot(page, `join-${scheme}`, { wait: 2500 }); });
  await ctx.close();
}

// The hub: always dark, desktop
if (!ONLY || ONLY.startsWith("hub")) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, colorScheme: "light" });
  const page = await ctx.newPage();
  const uid = await guest(page);
  await page.goto(`${BASE}/hub?fakeRouter`);
  await page.getByText("No cameras or mics yet.").waitFor({ timeout: 20000 });
  await step("hub-empty", () => shot(page, "hub-empty"));
  await step("hub-add", async () => {
    await page.getByRole("button", { name: "+ Add a camera" }).click();
    await shot(page, "hub-add-kind");
    await page.getByRole("button", { name: /^A video/ }).click();
    await shot(page, "hub-add-video");
    await page.getByRole("button", { name: "Cancel" }).click();
  });
  const addFile = async (name, room, file) => {
    await page.getByRole("button", { name: "+ Add a camera" }).click();
    await page.getByRole("button", { name: /^A video/ }).click();
    await page.locator('input[name="sourceName"]').fill(name);
    await page.locator('input[name="room"]').fill(room);
    await page.locator('input[type="file"]').setInputFiles(resolve(file));
    await page.getByRole("button", { name: "Add camera" }).click();
    await page.waitForTimeout(1500);
  };
  await step("hub-live", async () => {
    await addFile("Kitchen cam", "Kitchen", "assets/demo/fire-unattended.mp4");
    await addFile("Living room cam", "Living room", "assets/demo/cat-counter.mp4");
    const now = Date.now();
    await seed(`households/${uid}/events/h1`, fireEvent(new Date(now - 90_000)));
    await seed(`households/${uid}/events/h2`, warnEvent(new Date(now - 900_000)));
    await seed(`households/${uid}/events/h3`, babyEvent(new Date(now - 5_400_000)));
    await page.waitForTimeout(6000);
    await shot(page, "hub-live");
    await shot(page, "hub-live-full", { full: true });
  });
  await step("hub-info", async () => {
    await page.getByRole("button", { name: "Where it was decided" }).click();
    await shot(page, "hub-info-open");
    await page.getByRole("button", { name: "Details" }).click();
    await shot(page, "hub-details");
    await page.keyboard.press("Escape");
  });
  await step("hub-alarm", async () => {
    const r = await fetch(`${FS}/households/${uid}/sources`, { headers: { Authorization: "Bearer owner" } });
    const docs = (await r.json()).documents ?? [];
    const kitchen = docs.find((d) => d.fields?.name?.stringValue === "Kitchen cam");
    if (!kitchen) throw new Error("no Kitchen cam source doc");
    const sid = kitchen.name.split("/").pop();
    await seed(`households/${uid}/events/h4`, { ...fireEvent(new Date()), sourceId: sid });
    await page.waitForTimeout(3000);
    await shot(page, "hub-alarm");
  });
  await step("hub-tile-menu", async () => {
    await page.getByRole("button", { name: "Camera options" }).first().click();
    await shot(page, "hub-tile-menu");
    await page.keyboard.press("Escape");
  });
  await step("hub-rules", async () => {
    await page.getByRole("button", { name: "Rules", exact: true }).click();
    await shot(page, "hub-rules-open");
    await page.getByRole("button", { name: "+ New rule" }).click();
    await shot(page, "hub-rule-collection");
    await page.locator(".new-rule-tabs label", { hasText: "Custom" }).click();
    await shot(page, "hub-rule-custom");
    await page.getByRole("button", { name: "Close rules" }).click();
  });
  await step("hub-sound-menu", async () => {
    await page.getByRole("button", { name: "Sound" }).click();
    await shot(page, "hub-sound-menu");
    await page.keyboard.press("Escape");
  });
  await ctx.close();
}
await browser.close();
