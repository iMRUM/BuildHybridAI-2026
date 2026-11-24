// P43 screenshots: the hub (dark, 1920×1080 and 1280×800) and the phone screens (412×915, light and dark)
// against the Firebase emulators and `vite` dev, signed in as a guest.
//   PW_DIR=<dir with node_modules/playwright@1.57.0> node docs/design/p43/shoot.mjs <out dir>
// Needs: emulators (auth, firestore, storage) on 9099/8080/9199 and vite on 127.0.0.1:5173.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";

const require = createRequire(`${process.env.PW_DIR}/`);
const { chromium } = require("playwright");
const OUT = process.argv[2] ?? "docs/design/p43/before";
const BASE = "http://127.0.0.1:5173";
const FS = "http://127.0.0.1:8080/v1/projects/hearthguard-2026/databases/(default)/documents";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: `${homedir()}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`,
  args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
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

const shot = async (page, name) => {
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log("wrote", `${OUT}/${name}.png`);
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

// Phone screens, light and dark
for (const scheme of ["light", "dark"]) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, colorScheme: scheme });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/signin`);
  await shot(page, `signin-${scheme}`);
  const uid = await guest(page);
  await page.goto(`${BASE}/`);
  await shot(page, `modes-${scheme}`);
  await page.goto(`${BASE}/alerts`);
  await page.getByText("No alerts yet.").waitFor({ timeout: 15000 });
  await shot(page, `alerts-empty-${scheme}`);
  const now = Date.now();
  await seed(`households/${uid}/events/e1`, fireEvent(new Date(now - 20_000)));
  await seed(`households/${uid}/events/e2`, warnEvent(new Date(now - 600_000)));
  await page.goto(`${BASE}/alerts`);
  await page.getByText("Cat on the counter").first().waitFor({ timeout: 15000 });
  await shot(page, `alerts-feed-${scheme}`);
  await page.goto(`${BASE}/alerts/${uid}/e1`);
  await page.getByRole("button", { name: "Seen it" }).waitFor({ timeout: 15000 });
  await shot(page, `alert-detail-${scheme}`);
  await page.goto(`${BASE}/household`);
  await page.waitForTimeout(2500);
  await shot(page, `household-${scheme}`);
  await page.goto(`${BASE}/node`);
  await shot(page, `node-${scheme}`);
  await page.goto(`${BASE}/join/nobody/none`);
  await shot(page, `join-${scheme}`);
  await ctx.close();
}

// The hub: always dark, desktop
for (const [w, h, tag] of [[1920, 1080, ""], [1280, 800, "-1280"]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: "light" });
  const page = await ctx.newPage();
  await guest(page);
  await page.goto(`${BASE}/hub?fakeRouter`);
  await page.getByText("No cameras or mics yet.").waitFor({ timeout: 20000 });
  await shot(page, `hub-empty${tag}`);
  if (tag) { await ctx.close(); continue; }
  await page.getByRole("button", { name: "Rules", exact: true }).click();
  await shot(page, "hub-rules-open");
  await page.getByRole("button", { name: "Close rules" }).click();
  await page.getByRole("button", { name: "+ Add a camera" }).click();
  await shot(page, "hub-add-camera");
  await ctx.close();
}
await browser.close();
