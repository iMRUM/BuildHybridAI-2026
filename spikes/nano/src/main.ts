import type { GenerativeModel } from "firebase/ai";
import { checkAvailability, downloadModel } from "./availability";
import { blobToBase64, frameToJpeg, startWebcam } from "./capture";
import { initOnDeviceModel } from "./firebase";
import { buildPrompt, RULES } from "./prompt";
import { summarize } from "./stats";
import { validateResponse } from "./validate";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const avail = $("avail"), progress = $("progress"), source = $("source"), camstatus = $("camstatus");
const video = $<HTMLVideoElement>("video"), still = $<HTMLImageElement>("still");
const logEl = $("log"), summaryEl = $("summary"), label = $<HTMLInputElement>("label");
const runButtons = [$<HTMLButtonElement>("run1"), $<HTMLButtonElement>("run20")];

const latencies: number[] = [];
let callNo = 0;
let useStill = false;
let model: GenerativeModel | undefined;

function log(line: string) {
  logEl.textContent += line + "\n";
  console.log("[p02]", line);
}

async function refreshAvailability() {
  avail.textContent = await checkAvailability();
}

try {
  model = initOnDeviceModel();
} catch (e) {
  log(`INIT ERROR: ${e instanceof Error ? e.message : String(e)}`);
  runButtons.forEach((b) => (b.disabled = true));
}

log(`UA: ${navigator.userAgent}`);
void refreshAvailability();
startWebcam(video).then(
  () => (camstatus.textContent = "webcam on"),
  (e) => (camstatus.textContent = `webcam unavailable: ${e instanceof Error ? e.message : String(e)}`),
);

$("recheck").addEventListener("click", refreshAvailability);
$("download").addEventListener("click", async () => {
  const t0 = performance.now();
  try {
    await downloadModel((pct) => (progress.textContent = `${pct}%`));
    log(`model download/create finished in ${Math.round(performance.now() - t0)} ms`);
  } catch (e) {
    log(`DOWNLOAD ERROR: ${e instanceof Error ? e.message : String(e)}`);
  }
  await refreshAvailability();
});

$<HTMLInputElement>("file").addEventListener("change", (ev) => {
  const f = (ev.target as HTMLInputElement).files?.[0];
  if (!f) return;
  still.src = URL.createObjectURL(f);
  still.hidden = false;
  useStill = true;
  source.textContent = `file ${f.name}`;
});
$("usecam").addEventListener("click", () => {
  useStill = false;
  still.hidden = true;
  source.textContent = "webcam";
});

async function callOnce() {
  const i = ++callNo;
  const tag = `${label.value || "-"} / ${source.textContent}`;
  let data: string;
  try {
    if (useStill) await still.decode();
    data = await blobToBase64(await frameToJpeg(useStill ? still : video));
  } catch (e) {
    log(`#${i}  capture error: ${e instanceof Error ? e.message : String(e)}`);
    return;
  }
  const t0 = performance.now();
  try {
    const res = await model!.generateContent([buildPrompt(), { type: "inlineData", inlineData: { mimeType: "image/jpeg", data } }]);
    const ms = Math.round(performance.now() - t0);
    latencies.push(ms);
    const text = res.response.text();
    const v = validateResponse(text, RULES.map((r) => r.id));
    const body = v.ok
      ? v.results.map((r) => `${r.ruleId}:${r.match ? "Y" : "n"}@${r.confidence.toFixed(2)} p=${r.personPresent ? "Y" : "n"} "${r.note}"`).join(" | ")
      : text.replace(/\s+/g, " ").slice(0, 300);
    log(`#${i}  ${ms} ms  ${v.ok ? "valid" : `INVALID(${v.reason})`}  [${tag}]  ${body}`);
  } catch (e) {
    log(`#${i}  ${Math.round(performance.now() - t0)} ms  CALL ERROR  [${tag}]  ${e instanceof Error ? e.message : String(e)}`);
  }
}

function showSummary() {
  const s = summarize(latencies);
  summaryEl.textContent = `calls ok: ${s.n} · cold: ${s.cold ?? "-"} ms · warm median: ${s.warmMedian ?? "-"} ms · p95: ${s.p95 ?? "-"} ms`;
  log(`SUMMARY ${summaryEl.textContent}`);
}

async function runBatch(n: number) {
  runButtons.forEach((b) => (b.disabled = true));
  for (let k = 0; k < n; k++) await callOnce();
  showSummary();
  runButtons.forEach((b) => (b.disabled = !model));
}

runButtons[0].addEventListener("click", () => runBatch(1));
runButtons[1].addEventListener("click", () => runBatch(20));
$("copy").addEventListener("click", () => navigator.clipboard.writeText(logEl.textContent ?? ""));
