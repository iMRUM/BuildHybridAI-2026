// Harness page: replays labelled clips through the real cloud verifier and scores it.
import { getAI, GoogleAIBackend } from "firebase/ai";
import { app } from "../../../web/src/firebase/app";
import { ENV } from "../../../web/src/firebase/config";
import {
  CLOUD_PROMPTS,
  createCloudVerifier,
  decide,
  DEFAULT_MODEL,
  firebaseModelCall,
  LATEST_PROMPT_VERSION,
  loadCloudConfig,
  thresholdFor,
  type CloudConfig,
  type CloudResult,
} from "../../../web/src/inference/cloud";
import { buildDevicePrompt, buildQuestions, DEVICE_PROMPT_VERSION, DEVICE_THRESHOLD, parseDeviceReply } from "../../../web/src/inference/router/devicePrompt";
import { DEVICE_TIMEOUT_MS, nanoAvailability, onDeviceRunner } from "../../../web/src/inference/router/deviceModel";
import { BUILTIN_IDS, BUILTINS } from "../../../web/src/rules/builtins";
import type { CustomRule, Rule } from "../../../web/src/rules/model";
import { parseCustomRules } from "./customRules";
import { emptyFramePersonRate, deviceStats, deviceThresholds, planDeviceClips, type DeviceClipRow, type FrameReply } from "./device";
import { createBudget, QUOTA_KEY } from "./budget";
import { validateManifest, type ClipEntry } from "./manifest";
import { extractFrames, loadAudio, repoUrl } from "./media";
import { scoreRun, toMarkdown, type Outcome } from "./metrics";
import { AUDIO_RULES, callCostUsd, estimateJobUsd, estimateRunUsd, planJobs, VISUAL_RULES, type Job } from "./plan";
import { PRICES } from "./pricing";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const ruleById = new Map<string, Rule>(BUILTINS.map((r) => [r.id, r]));
const HARNESS_RULES = [...VISUAL_RULES, ...AUDIO_RULES];
let customRules: CustomRule[] = [];
let customErrors: string[] = [];
const DEFAULT_ON = new Set(["unattended-fire", "fire-attended", "person-fallen", "stove-left-on", "smoke-alarm", "baby-crying"]);

let storage: Storage | null = null;
try {
  storage = window.localStorage;
} catch {
  storage = null;
}
// On the quota project calls are free: no cap, and the spend is tracked apart from P06's.
const onQuota = ENV.name === "quota";
const budget = onQuota ? createBudget(storage, Infinity, QUOTA_KEY) : createBudget(storage);
const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });

type RunRow = Outcome & { costUsd: number };
type RunRecord = { meta: Record<string, unknown>; rows: RunRow[]; markdown: string };
declare global {
  interface Window {
    __harness: { config?: CloudConfig; clips: ClipEntry[]; errors: string[]; lastRun?: RunRecord; lastDeviceRun?: { meta: Record<string, unknown>; rows: DeviceClipRow[]; markdown: string }; running: boolean };
  }
}
window.__harness = { clips: [], errors: [], running: false };

let clips: ClipEntry[] = [];
let remoteConfig: CloudConfig;
let dryKey = "";
let stopRequested = false;

function settings() {
  const selected = HARNESS_RULES.filter((id) => $<HTMLInputElement>(`rule-${id}`)?.checked);
  const thresholds = Object.fromEntries(
    selected.map((id) => [id, Number($<HTMLInputElement>(`th-${id}`).value) || thresholdFor(id)]),
  );
  return {
    model: $<HTMLInputElement>("model").value.trim(),
    promptVersion: Number($<HTMLSelectElement>("prompt").value),
    repeats: Math.min(3, Math.max(1, Number($<HTMLInputElement>("repeats").value) || 1)),
    maxCalls: Math.max(1, Number($<HTMLInputElement>("maxCalls").value) || 60),
    selected,
    thresholds,
  };
}
const keyOf = (s: ReturnType<typeof settings>) => JSON.stringify(s);

function showBudget(extra = "") {
  const spent = budget.spentUsd();
  if (onQuota) {
    $("budget").innerHTML =
      `Quota project <b>${ENV.firebaseConfig.projectId}</b>: no cap. Spent here: <b>$${spent.toFixed(4)}</b>. ${extra}`;
    return;
  }
  $("budget").innerHTML =
    `P06 spend so far: <b>$${spent.toFixed(4)}</b> of $${budget.capUsd.toFixed(2)} ` +
    `(remaining $${(budget.capUsd - spent).toFixed(4)}). ${extra}`;
}
const onDevice = () => $<HTMLSelectElement>("where").value === "on-device";
const status = (html: string) => ($("status").innerHTML = html);

async function init() {
  remoteConfig = await loadCloudConfig(app);
  window.__harness.config = remoteConfig;
  $("config").textContent =
    `Remote Config: model ${remoteConfig.modelName}, prompt v${remoteConfig.promptVersion} (source: ${remoteConfig.source}).`;
  const models = [...new Set([remoteConfig.modelName, DEFAULT_MODEL, ...Object.keys(PRICES)])];
  $("models").innerHTML = models.map((m) => `<option value="${esc(m)}">`).join("");
  $<HTMLInputElement>("model").value = DEFAULT_MODEL;
  $("prompt").innerHTML = Object.keys(CLOUD_PROMPTS)
    .map((v) => `<option value="${v}" ${Number(v) === LATEST_PROMPT_VERSION ? "selected" : ""}>v${v}</option>`)
    .join("");
  // Custom rules (P53): tools/harness/clips/custom-rules.json. Listed after the built-ins, unchecked.
  const cr = await fetch(repoUrl("tools/harness/clips/custom-rules.json"));
  const parsed = cr.ok ? parseCustomRules(await cr.json(), BUILTIN_IDS) : { rules: [], errors: [] };
  customRules = parsed.rules;
  customErrors = parsed.errors;
  for (const r of customRules) ruleById.set(r.id, r);
  HARNESS_RULES.push(...customRules.map((r) => r.id));
  $("rules").innerHTML =
    "Rules: " +
    HARNESS_RULES.map(
      (id) => `<label><input type="checkbox" id="rule-${id}" ${DEFAULT_ON.has(id) ? "checked" : ""}/> ${id}</label>`,
    ).join("") +
    (customRules.length ? ' <button type="button" id="only-custom">Custom rules only</button>' : "");
  $("only-custom")?.addEventListener("click", () => {
    const custom = new Set(customRules.map((r) => r.id));
    for (const id of HARNESS_RULES) $<HTMLInputElement>(`rule-${id}`).checked = custom.has(id);
    $<HTMLInputElement>(`rule-${HARNESS_RULES[0]}`).dispatchEvent(new Event("change"));
  });
  $("thresholds").innerHTML =
    "Thresholds: " +
    HARNESS_RULES.map(
      (id) => `<label>${id} <input id="th-${id}" type="number" step="0.05" min="0" max="1" value="${thresholdFor(id)}" style="width:4em"/></label>`,
    ).join("");

  const res = await fetch(repoUrl("tools/harness/clips/manifest.json"));
  const checked = validateManifest(await res.json(), [...BUILTIN_IDS, ...customRules.map((r) => r.id)]);
  const errors = [...customErrors, ...checked.errors];
  clips = checked.clips;
  window.__harness.clips = clips;
  window.__harness.errors = errors;
  $("manifest").innerHTML = errors.length
    ? `<span class="bad">Manifest errors:</span><br>${errors.map(esc).join("<br>")}`
    : `${clips.length} clips (${clips.filter((c) => c.modality === "visual").length} visual, ${clips.filter((c) => c.modality === "audio").length} audio).`;
  showBudget();
  document.querySelectorAll("fieldset input, fieldset select").forEach((el) =>
    el.addEventListener("change", () => {
      if (onDevice()) {
        $<HTMLButtonElement>("run").disabled = false;
        status("On-device mode: no dry run or budget gate. Run uses Nano on this machine.");
      } else {
        $<HTMLButtonElement>("run").disabled = true;
        status("Settings changed: dry run again before running.");
      }
    }),
  );
}

function dryRun() {
  if (onDevice()) return status("On-device mode has no dry run: press Run.");
  const s = settings();
  const jobs = planJobs(clips, s.selected, s.repeats, customRules);
  let est: number;
  try {
    est = estimateRunUsd(jobs, s.model);
  } catch (err) {
    status(`<span class="bad">${esc(String(err))}</span>`);
    return;
  }
  const tooMany = jobs.length > s.maxCalls;
  const fits = budget.canAfford(est);
  dryKey = fits && !tooMany ? keyOf(s) : "";
  $<HTMLButtonElement>("run").disabled = !dryKey;
  showBudget(`This run: <b>${jobs.length}</b> calls, estimated <b>$${est.toFixed(4)}</b>.`);
  status(
    tooMany
      ? `<span class="bad">${jobs.length} calls exceed max calls ${s.maxCalls}.</span>`
      : fits
        ? "Dry run OK: Run is enabled."
        : `<span class="bad">The estimate would cross the $${budget.capUsd.toFixed(2)} cap: ask the owner first.</span>`,
  );
}

async function preview() {
  const first = clips.find((c) => c.modality === "visual");
  if (!first) return;
  const frames = await extractFrames(first.file, first.frames);
  $("thumbs").innerHTML =
    `<span class="muted">${esc(first.id)}:</span> ` +
    frames.map((f) => `<img alt="frame at ${f.atMs} ms" src="data:${f.mimeType};base64,${f.data}">`).join("");
  status(`Extracted ${frames.length} frames from ${esc(first.id)} (no calls made).`);
}

function render(rows: RunRow[], meta: { model: string; promptVersion: number; date: string; costUsd: number; thresholds: Record<string, number> }) {
  const th = (id: string) => meta.thresholds[id] ?? thresholdFor(id);
  const stats = scoreRun(rows, th);
  const markdown = toMarkdown(stats, meta);
  $("stats").innerHTML =
    "<table><tr><th>rule</th><th>TP</th><th>FP</th><th>FN</th><th>TN</th><th>precision</th><th>recall</th><th>p50 ms</th><th>p95 ms</th><th>errors</th><th>invalid</th></tr>" +
    stats
      .map(
        (s) =>
          `<tr><td>${s.ruleId}${s.enough ? "" : ' <span class="muted">(n too small)</span>'}</td><td>${s.tp}</td><td>${s.fp}</td><td>${s.fn}</td><td>${s.tn}</td>` +
          `<td>${s.precision === null ? "–" : (s.precision * 100).toFixed(0) + "%"}</td><td>${s.recall === null ? "–" : (s.recall * 100).toFixed(0) + "%"}</td>` +
          `<td>${s.p50Ms?.toFixed(0) ?? "–"}</td><td>${s.p95Ms?.toFixed(0) ?? "–"}</td><td>${s.errors}</td><td>${s.invalid}</td></tr>`,
      )
      .join("") +
    "</table>";
  $<HTMLTextAreaElement>("markdown").value = markdown;
  $("clips").innerHTML =
    "<table><tr><th>clip</th><th>rule</th><th>label</th><th>outcome</th><th>conf</th><th>alert text</th><th>note / error</th><th>ms</th><th>$</th></tr>" +
    rows
      .map((r) => {
        const d = decide(r.result, th(r.ruleId));
        const right = d === "undecided" ? "" : (d === "confirmed") === r.label ? "good" : "bad";
        const res = r.result;
        return (
          `<tr><td>${esc(r.clipId)}</td><td>${r.ruleId}</td><td>${r.label}</td><td class="${right}">${d}</td>` +
          `<td>${res.ok ? res.confidence.toFixed(2) : ""}</td><td>${res.ok ? esc(res.alertText) : ""}</td>` +
          `<td>${esc(res.ok ? res.note : `${res.reason}: ${res.message}`)}</td><td>${res.latencyMs}</td><td>${r.costUsd.toFixed(5)}</td></tr>`
        );
      })
      .join("") +
    "</table>";
  return markdown;
}

async function runJob(verifier: ReturnType<typeof createCloudVerifier>, job: Job, clip: ClipEntry): Promise<CloudResult[]> {
  if (job.kind === "visual") {
    const rule = ruleById.get(job.callRuleIds[0])!;
    const frames = await extractFrames(clip.file, clip.frames);
    return [await verifier.verifyVisual({ rule, frames, device: null, room: clip.room, sourceName: "Harness camera", unattended: clip.unattended ?? null })];
  }
  const clipData = await loadAudio(clip.file);
  const rules = job.callRuleIds.map((id) => ruleById.get(id)!);
  return verifier.classifyAudio({ rules, clip: clipData, room: clip.room, sourceName: "Harness microphone" });
}

const DEVICE_META = (date: string) => ({
  model: "on-device (Nano)",
  promptVersion: DEVICE_PROMPT_VERSION,
  date,
  costUsd: 0,
  thresholds: {} as Record<string, number>,
  where: "on-device" as const,
});

function renderDevice(rows: DeviceClipRow[], date: string) {
  const stats = deviceStats(rows);
  const markdown = toMarkdown(stats, { ...DEVICE_META(date), thresholds: deviceThresholds(stats) });
  const n = (v: number | null) => (v === null ? "–" : (v * 100).toFixed(0) + "%");
  $("stats").innerHTML =
    "<table><tr><th>rule</th><th>TP</th><th>FP</th><th>FN</th><th>TN</th><th>precision</th><th>recall</th><th>p50 ms</th><th>p95 ms</th><th>errors</th></tr>" +
    stats
      .map(
        (s) =>
          `<tr><td>${s.ruleId}${s.enough ? "" : ' <span class="muted">(n too small)</span>'}</td><td>${s.tp}</td><td>${s.fp}</td><td>${s.fn}</td><td>${s.tn}</td>` +
          `<td>${n(s.precision)}</td><td>${n(s.recall)}</td><td>${s.p50Ms?.toFixed(0) ?? "–"}</td><td>${s.p95Ms?.toFixed(0) ?? "–"}</td><td>${s.errors}</td></tr>`,
      )
      .join("") +
    "</table>";
  $<HTMLTextAreaElement>("markdown").value = markdown;
  const e = emptyFramePersonRate(rows);
  $("clips").innerHTML =
    `<p>Empty-room frames where Nano saw a person: ${e.withPerson} of ${e.frames}.</p>` +
    "<table><tr><th>clip</th><th>frames</th><th>person per frame</th><th>matches (any frame)</th></tr>" +
    rows
      .map((r) => {
        const matched = r.questions
          .filter((q) => r.frames.some((f) => f.ok && f.answers.get(q.q) && f.answers.get(q.q)!.match && f.answers.get(q.q)!.confidence >= DEVICE_THRESHOLD))
          .map((q) => q.ruleIds.join("/"));
        const people = r.frames.map((f) => (f.ok ? (f.personPresent ? "yes" : "no") : "err")).join(" ");
        return `<tr><td>${esc(r.clipId)}</td><td>${r.frames.length}</td><td>${people}</td><td>${esc(matched.join(", ") || "none")}</td></tr>`;
      })
      .join("") +
    "</table>";
  return markdown;
}

async function runDevice() {
  const availability = await nanoAvailability();
  if (availability !== "available") return status(`<span class="bad">Nano unavailable (${availability}).</span>`);
  const s = settings();
  const visual = [...BUILTINS, ...customRules].filter((r) => r.modality === "visual");
  const wanted = s.selected.filter((id) => visual.some((r) => r.id === id));
  const questions = buildQuestions(visual.filter((r) => wanted.includes(r.id)));
  const prompt = buildDevicePrompt(questions);
  const runner = onDeviceRunner(ai);
  const rows: DeviceClipRow[] = [];
  const date = new Date().toISOString();
  stopRequested = false;
  window.__harness.running = true;
  $<HTMLButtonElement>("run").disabled = true;
  $<HTMLButtonElement>("stop").disabled = false;
  const plan = planDeviceClips(clips, wanted, s.repeats, s.maxCalls);
  const todo = plan.clips;
  try {
    for (const [i, clip] of todo.entries()) {
      if (stopRequested) {
        status(`Stopped after ${i} of ${todo.length} clips.`);
        break;
      }
      status(`Clip ${i + 1} of ${todo.length}: ${esc(clip.id)} (on-device)…`);
      const frames: FrameReply[] = [];
      for (const f of await extractFrames(clip.file, clip.frames)) {
        const t0 = performance.now();
        try {
          const bytes = Uint8Array.from(atob(f.data), (ch) => ch.charCodeAt(0));
          const reply = await runner({ prompt, jpeg: new Blob([bytes], { type: f.mimeType }), timeoutMs: DEVICE_TIMEOUT_MS });
          const latencyMs = Math.round(performance.now() - t0);
          const parsed = parseDeviceReply(reply.text, questions);
          frames.push(
            parsed.ok
              ? { ok: true, personPresent: parsed.value.personPresent, answers: parsed.value.answers, latencyMs }
              : { ok: false, message: parsed.message, latencyMs },
          );
        } catch (err) {
          frames.push({ ok: false, message: String(err), latencyMs: Math.round(performance.now() - t0) });
        }
      }
      rows.push({ clipId: clip.id, labels: clip.labels, unattended: clip.unattended ?? null, questions, frames });
      renderDevice(rows, date);
    }
    if (!stopRequested)
      status(
        plan.truncated
          ? `<span class="bad">Stopped at ${rows.length} clips: the next would exceed max calls ${s.maxCalls} (one call per frame).</span>`
          : `Done: ${rows.length} clips on-device.`,
      );
  } catch (err) {
    status(`<span class="bad">Run failed: ${esc(String(err))}</span>`);
  } finally {
    const markdown = renderDevice(rows, date);
    window.__harness.lastDeviceRun = { meta: { ...DEVICE_META(date), selected: wanted, prompt }, rows, markdown };
    window.__harness.running = false;
    $<HTMLButtonElement>("stop").disabled = true;
    $<HTMLButtonElement>("run").disabled = false;
  }
}

async function run() {
  if (onDevice()) return runDevice();
  const s = settings();
  if (keyOf(s) !== dryKey) return status("Dry run first.");
  const jobs = planJobs(clips, s.selected, s.repeats, customRules);
  const config: CloudConfig = { modelName: s.model, promptVersion: s.promptVersion, source: remoteConfig.source };
  const verifier = createCloudVerifier({ call: firebaseModelCall(ai), config });
  const rows: RunRow[] = [];
  const date = new Date().toISOString();
  let runCost = 0;
  stopRequested = false;
  window.__harness.running = true;
  $<HTMLButtonElement>("run").disabled = true;
  $<HTMLButtonElement>("stop").disabled = false;
  const byId = new Map(clips.map((c) => [c.id, c]));
  const meta = () => ({ model: s.model, promptVersion: s.promptVersion, date, costUsd: runCost, thresholds: s.thresholds });
  try {
    for (const [i, job] of jobs.entries()) {
      if (stopRequested) {
        status(`Stopped after ${i} of ${jobs.length} calls.`);
        break;
      }
      if (!budget.canAfford(estimateJobUsd(job, s.model))) {
        status(`<span class="bad">Stopped: the next call would cross the $${budget.capUsd.toFixed(2)} cap.</span>`);
        break;
      }
      status(`Call ${i + 1} of ${jobs.length}: ${esc(job.clipId)} (${job.callRuleIds.join(", ")})…`);
      // A clip that cannot be read (e.g. a video seek that never finishes) counts as an error for
      // that clip instead of ending the whole run.
      const results = await runJob(verifier, job, byId.get(job.clipId)!).catch((err): CloudResult[] =>
        job.callRuleIds.map((ruleId) => ({
          ok: false,
          reason: "unavailable",
          message: `media: ${String(err)}`,
          ruleId,
          latencyMs: 0,
          model: s.model,
          promptVersion: s.promptVersion,
          usage: null,
        })),
      );
      const cost = callCostUsd(results, job, s.model);
      budget.add(cost);
      runCost += cost;
      results.forEach((result, k) => {
        if (result.ruleId in job.score)
          rows.push({ clipId: job.clipId, ruleId: result.ruleId, label: job.score[result.ruleId], result, costUsd: k === 0 ? cost : 0 });
      });
      showBudget(`This run so far: $${runCost.toFixed(4)}.`);
      render(rows, meta());
      if (i === jobs.length - 1) status(`Done: ${jobs.length} calls, $${runCost.toFixed(4)}.`);
    }
  } catch (err) {
    status(`<span class="bad">Run failed: ${esc(String(err))}</span>`);
  } finally {
    const markdown = render(rows, meta());
    window.__harness.lastRun = { meta: { ...meta(), calls: jobs.length, selected: s.selected }, rows, markdown };
    window.__harness.running = false;
    dryKey = "";
    $<HTMLButtonElement>("stop").disabled = true;
    showBudget(`Last run: $${runCost.toFixed(4)}.`);
  }
}

$("dry").addEventListener("click", dryRun);
$("run").addEventListener("click", () => void run());
$("stop").addEventListener("click", () => (stopRequested = true));
$("preview").addEventListener("click", () => void preview().catch((e) => status(`<span class="bad">${esc(String(e))}</span>`)));
$("copy").addEventListener("click", () => void navigator.clipboard?.writeText($<HTMLTextAreaElement>("markdown").value).catch(() => {}));
$("download").addEventListener("click", () => {
  const { lastDeviceRun: d, lastRun: c } = window.__harness;
  const run = d && (!c || String(d.meta.date) > String(c.meta.date)) ? d : c;
  if (!run) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(run, null, 1)], { type: "application/json" }));
  a.download = `harness-${String(run.meta.date).replace(/[:.]/g, "-")}.json`;
  a.click();
});
init().catch((err) => status(`<span class="bad">Init failed: ${esc(String(err))}</span>`));
