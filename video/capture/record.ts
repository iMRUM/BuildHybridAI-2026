// Records one real take of the hosted app for the P19 video.
//   npx tsx capture/record.ts [takeName]
// Writes video/raw/<take>/: hub.webm, main.webm, backup.webm (Playwright), audio.wav (hub's sound, via a
// PulseAudio null sink), trace.jsonl (every second: each window's visible text), actions.json (when each
// scripted action happened). All times are seconds from t0, the moment audio capture starts.
import { spawn, execSync, type ChildProcess } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserContext, Page } from "playwright";
import { HOSTED, launch, type Role } from "./browser";

const ROOT = join(__dirname, "..", "..");
const take = process.argv[2] ?? `take-${new Date().toISOString().replace(/[:.]/g, "-")}`;
const dir = join(__dirname, "..", "raw", take);
const SINK = "hgvideo";
const START_FLOOR_SEC = Number(process.env.START_FLOOR_SEC ?? 130);
const FIRE_WATCH_SEC = Number(process.env.FIRE_WATCH_SEC ?? 170);
const CAT_WATCH_SEC = Number(process.env.CAT_WATCH_SEC ?? 75);
const FALL_WATCH_SEC = Number(process.env.FALL_WATCH_SEC ?? 150);

mkdirSync(dir, { recursive: true });
const actions: Record<string, number> = {};
let t0 = 0;
const now = () => (Date.now() - t0) / 1000;
const mark = (name: string) => {
  actions[name] = Number(now().toFixed(2));
  console.log(`[${actions[name].toFixed(1)}s] ${name}`);
  writeFileSync(join(dir, "actions.json"), JSON.stringify(actions, null, 2));
};
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));

function silenceWav(): string {
  const p = join(dir, "..", "silence.wav");
  if (!existsSync(p)) execSync(`ffmpeg -loglevel error -y -f lavfi -i anullsrc=r=48000:cl=mono -t 30 "${p}"`);
  return p;
}

async function addVideoSource(hub: Page, name: string, room: string, file: string) {
  await hub.getByRole("button", { name: "Add a camera" }).first().click();
  await hub.getByRole("button", { name: /A video/ }).click();
  await hub.locator('input[name="sourceName"]').fill(name);
  await hub.locator('input[name="room"]').fill(room);
  await hub.locator('input[type="file"]').setInputFiles(file);
  await hub.getByRole("button", { name: "Add camera" }).click();
  mark(`source:${room}`);
}

/** Opens the newest alert with this title on a phone window (the detail shows who was reached and the check-in). */
async function openAlert(p: Page, title: string, label: string) {
  await p.getByRole("link", { name: new RegExp(title) }).first().click({ timeout: 90000 });
  mark(label);
}

async function removeSource(hub: Page, room: string) {
  const tile = hub.locator(".tile", { hasText: room }).first();
  await tile.getByRole("button", { name: "Camera options" }).click();
  await hub.getByRole("menuitem", { name: "Remove" }).click();
  await tile.getByRole("button", { name: "Yes" }).click();
  mark(`removed:${room}`);
}

async function writeCatRule(hub: Page) {
  await hub.getByRole("button", { name: "Edit rules" }).click();
  await hub.getByRole("button", { name: "+ New rule" }).first().click();
  const box = hub.locator("#rule-describe");
  await box.waitFor({ timeout: 15000 });
  mark("ruleTypingStart");
  await box.pressSequentially("When the cat is on the kitchen counter, play a bark", { delay: 45 });
  mark("ruleTyped");
  await hub.getByRole("button", { name: "Generate" }).click();
  await hub.getByRole("button", { name: "Save rule" }).waitFor({ timeout: 60000 });
  mark("ruleDrafted");
  await sleep(4);
  await hub.getByRole("button", { name: "Save rule" }).click();
  mark("ruleSaved");
  await sleep(2);
  await hub.keyboard.press("Escape");
}

async function trace(pages: Record<Role, Page>, stop: { done: boolean }) {
  const file = join(dir, "trace.jsonl");
  while (!stop.done) {
    const t = Number(now().toFixed(2));
    const row: Record<string, unknown> = { t };
    for (const [role, p] of Object.entries(pages)) {
      row[role] = await p.innerText("body", { timeout: 800 }).catch(() => "");
    }
    appendFileSync(file, JSON.stringify(row) + "\n");
    await sleep(1);
  }
}

async function main() {
  // Hub audio goes to a null sink so ffmpeg records exactly what the hub plays.
  const mod = execSync(`pactl load-module module-null-sink sink_name=${SINK} sink_properties=device.description=${SINK}`).toString().trim();
  let ff: ChildProcess | null = null;
  const contexts: BrowserContext[] = [];
  const stop = { done: false };
  try {
    const silence = silenceWav();
    const launched: Record<string, number> = {};
    const stampBase = Date.now();
    actions.stampBase = stampBase;
    launched.hub = Date.now();
    const hubCtx = await launch("hub", {
      recordDir: join(dir, "v-hub"),
      env: { PULSE_SINK: SINK },
      stampBase,
      position: { x: 0, y: 0 },
      extraArgs: ["--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${silence}`, "--enable-speech-dispatcher"],
    });
    launched.main = Date.now();
    const mainCtx = await launch("main", { stampBase, recordDir: join(dir, "v-main"), position: { x: 1100, y: 40 } });
    launched.backup = Date.now();
    const backupCtx = await launch("backup", { stampBase, recordDir: join(dir, "v-backup"), position: { x: 1500, y: 40 } });
    contexts.push(hubCtx, mainCtx, backupCtx);
    const [hub, main, backup] = [hubCtx, mainCtx, backupCtx].map((c) => c.pages()[0]);

    ff = spawn("ffmpeg", ["-loglevel", "error", "-y", "-f", "pulse", "-i", `${SINK}.monitor`, "-ac", "2", "-ar", "48000", join(dir, "audio.wav")]);
    t0 = Date.now();
    mark("t0");
    actions.t0Epoch = t0;
    // Playwright starts each video when its context opens: video time = take time + offset.
    for (const [role, at] of Object.entries(launched)) actions[`videoOffset:${role}`] = Number(((t0 - at) / 1000).toFixed(2));

    await Promise.all([main.goto(HOSTED + "/alerts"), backup.goto(HOSTED + "/alerts"), hub.goto(HOSTED + "/hub")]);
    void trace({ hub, main, backup }, stop);
    await hub.getByRole("button", { name: "Turn sound on" }).click({ timeout: 15000 }).catch(() => console.log("no sound button"));
    mark("hubReady");

    // Unattended means nobody seen in the room for 2 min after the hub starts (P05 start floor).
    await sleep(START_FLOOR_SEC);
    await addVideoSource(hub, "Living room camera", "Living room", join(ROOT, "assets/demo/fire-unattended.mp4"));
    await sleep(FIRE_WATCH_SEC); // fire, cloud confirm, push, siren, escalation after the household's wait
    await hub.getByRole("button", { name: "Stop siren" }).first().click({ timeout: 3000 }).catch(() => console.log("no siren to stop"));
    mark("sirenStopped");
    await openAlert(main, "Unattended fire", "mainDetailOpen").catch((e) => console.log("main detail failed", String(e).slice(0, 120)));
    // The fire clip loops and its rule re-fires every 2 min; take it away so the cat and fall stay clean.
    await removeSource(hub, "Living room").catch((e) => console.log("remove Living room failed", String(e).slice(0, 120)));

    await addVideoSource(hub, "Kitchen camera", "Kitchen", join(ROOT, "assets/generated/P19/cat-leaves.mp4"));
    await writeCatRule(hub);
    await sleep(CAT_WATCH_SEC);
    await removeSource(hub, "Kitchen").catch((e) => console.log("remove Kitchen failed", String(e).slice(0, 120)));

    await main.goto(HOSTED + "/alerts");
    await addVideoSource(hub, "Hallway camera", "Hallway", join(ROOT, "assets/demo/fall-hold.mp4"));
    const fallStart = now();
    await openAlert(backup, "Person fallen", "backupDetailOpen").catch((e) => console.log("backup detail failed", String(e).slice(0, 120)));
    await sleep(Math.max(0, FALL_WATCH_SEC - (now() - fallStart))); // fall, cloud, "Are you OK?", 10 s, no answer, backup pushed

    await hub.getByRole("button", { name: "How it decided" }).first().click().catch(() => console.log("no How it decided"));
    mark("infoOpen");
    await sleep(12);
    mark("takeEnd");
  } finally {
    stop.done = true;
    await sleep(1.5);
    for (const c of contexts) await c.close().catch(() => {});
    ff?.kill("SIGINT");
    await sleep(1);
    execSync(`pactl unload-module ${mod}`);
    for (const role of ["hub", "main", "backup"]) {
      const vdir = join(dir, `v-${role}`);
      const f = existsSync(vdir) ? execSync(`ls "${vdir}"`).toString().trim().split("\n")[0] : "";
      if (f) renameSync(join(vdir, f), join(dir, `${role}.webm`));
    }
    console.log("take written to", dir);
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
