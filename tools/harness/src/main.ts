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
import { BUILTINS } from "../../../web/src/rules/builtins";
import { emptyFramePersonRate, deviceStats, deviceThresholds, planDeviceClips, type DeviceClipRow, type FrameReply } from "./device";
import { createBudget, QUOTA_KEY } from "./budget";
import { validateManifest, type ClipEntry } from "./manifest";
import { extractFrames, loadAppAudio, repoUrl } from "./media";
import { scoreRun, toMarkdown, type Outcome, type RuleStats } from "./metrics";
import { compareMarkdown, parseSweep, PRESETS, QUOTA_ENDS_MS, quotaOpen, reportMarkdown, type RunConfig, type SweepRecord } from "./sweep";
import { createSweepStore } from "./sweepStore";
import { BANDS, bandSweep, perRuleBest, simulateHandoff } from "./cascade";
import { loadReferences, withReferences, type Reference } from "./references";
import type { ThinkingMode } from "../../../web/src/inference/cloud/verifier";
import { AUDIO_RULES, callCostUsd, estimateJobUsd, estimateRunUsd, planJobs, VISUAL_RULES, type Job } from "./plan";
import { PRICES } from "./pricing";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const ruleById = new Map(BUILTINS.map((r) => [r.id, r]));
const HARNESS_RULES = [...VISUAL_RULES, ...AUDIO_RULES];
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
/** Harness-only example sounds (P46 Task 7): built once per page, on first use. */
const REFS_AVAILABLE = true;
let refsPromise: Promise<Reference[]> | null = null;
const references = () =>
  (refsPromise ??= loadReferences(ai).catch((err) => {
    refsPromise = null;
    throw err;
  }));
type RunRecord = { meta: Record<string, unknown>; rows: RunRow[]; markdown: string };
declare global {
  interface Window {
    __harness: { config?: CloudConfig; clips: ClipEntry[]; errors: string[]; lastRun?: RunRecord; lastDeviceRun?: { meta: Record<string, unknown>; rows: DeviceClipRow[]; markdown: string }; running: boolean; sweep?: { running: boolean; records: SweepRecord[] } };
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
    thinking: $<HTMLSelectElement>("thinking").value as ThinkingMode,
    frames: Math.min(5, Math.max(1, Number($<HTMLInputElement>("frames").value) || 5)),
    jpegMaxSide: Math.max(128, Number($<HTMLInputElement>("jpegMaxSide").value) || 640),
    jpegQuality: Math.min(1, Math.max(0.3, Number($<HTMLInputElement>("jpegQuality").value) || 0.8)),
    audioBeforeMs: Math.min(4000, Math.max(1000, Number($<HTMLInputElement>("audioBeforeMs").value) || 4000)),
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
  $("rules").innerHTML =
    "Rules: " +
    HARNESS_RULES.map(
      (id) => `<label><input type="checkbox" id="rule-${id}" ${DEFAULT_ON.has(id) ? "checked" : ""}/> ${id}</label>`,
    ).join("");
  $("thresholds").innerHTML =
    "Thresholds: " +
    HARNESS_RULES.map(
      (id) => `<label>${id} <input id="th-${id}" type="number" step="0.05" min="0" max="1" value="${thresholdFor(id)}" style="width:4em"/></label>`,
    ).join("");

  const res = await fetch(repoUrl("tools/harness/clips/manifest.json"));
  const { clips: valid, errors } = validateManifest(await res.json(), BUILTINS.map((b) => b.id));
  clips = valid;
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
  const jobs = planJobs(clips, s.selected, s.repeats, s.frames);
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

function statsTable(caption: string, stats: RuleStats[]): string {
  return (
    `<table><caption>${caption}</caption><tr><th>rule</th><th>TP</th><th>FP</th><th>FN</th><th>TN</th><th>precision</th><th>recall</th><th>p50 ms</th><th>p95 ms</th><th>errors</th><th>invalid</th><th>tokens in/out</th><th>$</th><th>$/correct</th></tr>` +
    stats
      .map(
        (s) =>
          `<tr><td>${s.ruleId}${s.enough ? "" : ' <span class="muted">(n too small)</span>'}</td><td>${s.tp}</td><td>${s.fp}</td><td>${s.fn}</td><td>${s.tn}</td>` +
          `<td>${s.precision === null ? "–" : (s.precision * 100).toFixed(0) + "%"}</td><td>${s.recall === null ? "–" : (s.recall * 100).toFixed(0) + "%"}</td>` +
          `<td>${s.p50Ms?.toFixed(0) ?? "–"}</td><td>${s.p95Ms?.toFixed(0) ?? "–"}</td><td>${s.errors}</td><td>${s.invalid}</td>` +
          `<td>${Math.round(s.inputTokens)} / ${Math.round(s.outputTokens)}</td><td>${s.costUsd.toFixed(5)}</td><td>${s.costPerCorrectUsd?.toFixed(5) ?? "–"}</td></tr>`,
      )
      .join("") +
    "</table>"
  );
}

function render(rows: RunRow[], meta: { model: string; promptVersion: number; date: string; costUsd: number; thresholds: Record<string, number> }) {
  const th = (id: string) => meta.thresholds[id] ?? thresholdFor(id);
  const stats = scoreRun(rows, th);
  const app = scoreRun(rows, th, "app");
  const markdown = `${toMarkdown(stats, meta)}\n\nApp column (no trigger = no call; smoke-alarm needs the beep pattern):\n\n${toMarkdown(app, meta)}`;
  $("stats").innerHTML = statsTable("Cloud alone", stats) + statsTable("App (with the on-device gate)", app);
  $<HTMLTextAreaElement>("markdown").value = markdown;
  $("clips").innerHTML =
    "<table><tr><th>clip</th><th>rule</th><th>label</th><th>outcome</th><th>conf</th><th>alert text</th><th>note / error</th><th>ms</th><th>$</th></tr>" +
    rows
      .map((r) => {
        const d = decide(r.result, th(r.ruleId));
        const right = d === "undecided" ? "" : (d === "confirmed") === r.label ? "good" : "bad";
        const res = r.result;
        const gate = r.gate ? ` <span class="muted">${r.gate.triggered ? (r.gate.alarmPattern ?? "no pattern") : "no trigger"}</span>` : "";
        return (
          `<tr><td>${esc(r.clipId)}${gate}</td><td>${r.ruleId}</td><td>${r.label}</td><td class="${right}">${d}</td>` +
          `<td>${res.ok ? res.confidence.toFixed(2) : ""}</td><td>${res.ok ? esc(res.alertText) : ""}</td>` +
          `<td>${esc(res.ok ? res.note : `${res.reason}: ${res.message}`)}</td><td>${res.latencyMs}</td><td>${r.costUsd.toFixed(5)}</td></tr>`
        );
      })
      .join("") +
    "</table>";
  return markdown;
}

async function runJob(
  verifier: ReturnType<typeof createCloudVerifier>,
  job: Job,
  clip: ClipEntry,
  cfg: RunConfig,
): Promise<{ results: CloudResult[]; gate?: Outcome["gate"] }> {
  if (job.kind === "visual") {
    const rule = ruleById.get(job.callRuleIds[0])!;
    const frames = await extractFrames(clip.file, clip.frames, { count: cfg.frames, maxSide: cfg.jpegMaxSide, quality: cfg.jpegQuality });
    return {
      results: [await verifier.verifyVisual({ rule, frames, device: null, room: clip.room, sourceName: "Harness camera", unattended: clip.unattended ?? null })],
    };
  }
  const audio = await loadAppAudio(clip.file, cfg.audioBeforeMs, cfg.audioAfterMs);
  const rules = job.callRuleIds.map((id) => ruleById.get(id)!);
  return {
    results: await verifier.classifyAudio({ rules, clip: audio.clip, room: clip.room, sourceName: "Harness microphone" }),
    gate: { triggered: audio.triggered, alarmPattern: audio.alarmPattern },
  };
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
  const wanted = s.selected.filter((id) => VISUAL_RULES.includes(id));
  const questions = buildQuestions(BUILTINS.filter((r) => wanted.includes(r.id)));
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
      // As in the cloud loop: a clip whose video never loads is an error for that clip, not the run.
      const extracted = await extractFrames(clip.file, clip.frames).catch((err) => {
        frames.push({ ok: false, message: `media: ${String(err)}`, latencyMs: 0 });
        return [];
      });
      for (const f of extracted) {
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

/**
 * Runs one config, a call at a time. Stops before any call after the quota closes (Mon 2026-11-23
 * 23:59 PT), on Stop, or at the budget cap; the record then has complete: false.
 */
async function runConfig(
  cfg: RunConfig,
  onProgress: (rows: RunRow[], costUsd: number, message: string) => void,
): Promise<SweepRecord & { rows: RunRow[] }> {
  const jobs = planJobs(clips, cfg.rules, cfg.repeats, cfg.frames);
  const rows: RunRow[] = [];
  const date = new Date().toISOString();
  let cost = 0;
  const record = (complete: boolean, error?: string) => ({ config: cfg, date, complete, rows, costUsd: cost, ...(error ? { error } : {}) });
  if (!(cfg.model in PRICES)) return record(false, `no price for ${cfg.model} in pricing.ts`);
  const config: CloudConfig = { modelName: cfg.model, promptVersion: cfg.promptVersion, source: remoteConfig.source };
  let call = firebaseModelCall(ai);
  if (cfg.references) {
    try {
      call = withReferences(call, await references());
    } catch (err) {
      return record(false, `references: ${String(err)}`);
    }
  }
  const verifier = createCloudVerifier({ call, config, thinking: cfg.thinking });
  const byId = new Map(clips.map((c) => [c.id, c]));
  for (const [i, job] of jobs.entries()) {
    if (stopRequested) {
      onProgress(rows, cost, `${cfg.label}: stopped after ${i} of ${jobs.length} calls.`);
      return record(false, "stopped");
    }
    if (onQuota && !quotaOpen(Date.now())) {
      onProgress(rows, cost, "Quota closed at Mon 2026-11-23 23:59 PT: no more calls on the quota project.");
      return record(false, "quota closed");
    }
    if (!budget.canAfford(estimateJobUsd(job, cfg.model))) {
      onProgress(rows, cost, `Stopped: the next call would cross the $${budget.capUsd.toFixed(2)} cap.`);
      return record(false, "budget cap");
    }
    onProgress(rows, cost, `${cfg.label}: call ${i + 1} of ${jobs.length}: ${job.clipId} (${job.callRuleIds.join(", ")})…`);
    // A clip that cannot be read (e.g. a video seek that never finishes) counts as an error for
    // that clip instead of ending the whole run.
    const { results, gate } = await runJob(verifier, job, byId.get(job.clipId)!, cfg).catch((err) => ({
      results: job.callRuleIds.map(
        (ruleId): CloudResult => ({
          ok: false,
          reason: "unavailable",
          message: `media: ${String(err)}`,
          ruleId,
          latencyMs: 0,
          model: cfg.model,
          promptVersion: cfg.promptVersion,
          usage: null,
        }),
      ),
      gate: undefined,
    }));
    const callCost = callCostUsd(results, job, cfg.model);
    budget.add(callCost);
    cost += callCost;
    // One call's cost and tokens, split evenly over the rows it is scored on.
    const usage = results.find((r) => r.usage)?.usage;
    const scored = results.filter((r) => r.ruleId in job.score);
    const n = Math.max(1, scored.length);
    for (const result of scored)
      rows.push({
        clipId: job.clipId,
        ruleId: result.ruleId,
        label: job.score[result.ruleId],
        result,
        repeat: job.repeat,
        costUsd: callCost / n,
        inputTokens: (usage?.inputTokens ?? 0) / n,
        outputTokens: (usage?.outputTokens ?? 0) / n,
        ...(gate ? { gate } : {}),
      });
    onProgress(rows, cost, "");
  }
  return record(true);
}

function begin() {
  stopRequested = false;
  window.__harness.running = true;
  $<HTMLButtonElement>("run").disabled = true;
  $<HTMLButtonElement>("runSweep").disabled = true;
  $<HTMLButtonElement>("stop").disabled = false;
}
function end() {
  window.__harness.running = false;
  dryKey = "";
  $<HTMLButtonElement>("stop").disabled = true;
  $<HTMLButtonElement>("runSweep").disabled = false;
}

async function run() {
  if (onDevice()) return runDevice();
  const s = settings();
  if (keyOf(s) !== dryKey) return status("Dry run first.");
  const cfg: RunConfig = {
    label: "single",
    model: s.model,
    promptVersion: s.promptVersion,
    thinking: s.thinking,
    frames: s.frames,
    jpegMaxSide: s.jpegMaxSide,
    jpegQuality: s.jpegQuality,
    audioBeforeMs: s.audioBeforeMs,
    audioAfterMs: 1000,
    references: false,
    rules: s.selected,
    repeats: s.repeats,
  };
  const date = new Date().toISOString();
  const meta = (costUsd: number) => ({ model: s.model, promptVersion: s.promptVersion, date, costUsd, thresholds: s.thresholds });
  begin();
  let rec: Awaited<ReturnType<typeof runConfig>> | undefined;
  try {
    rec = await runConfig(cfg, (rows, cost, msg) => {
      if (msg) status(esc(msg));
      showBudget(`This run so far: $${cost.toFixed(4)}.`);
      render(rows, meta(cost));
    });
    if (rec.complete) status(`Done: ${rec.rows.length} scored rows, $${rec.costUsd.toFixed(4)}.`);
    else if (rec.error && rec.error !== "stopped") status(`<span class="bad">${esc(rec.error)}</span>`);
  } catch (err) {
    status(`<span class="bad">Run failed: ${esc(String(err))}</span>`);
  } finally {
    if (rec) {
      const markdown = render(rec.rows, meta(rec.costUsd));
      window.__harness.lastRun = { meta: { ...meta(rec.costUsd), config: cfg, calls: planJobs(clips, cfg.rules, cfg.repeats, cfg.frames).length }, rows: rec.rows, markdown };
      showBudget(`Last run: $${rec.costUsd.toFixed(4)}.`);
    }
    end();
  }
}

// ---- Sweep (P46) ----

const sweepStore = createSweepStore(storage);
const promptVersions = () => Object.keys(CLOUD_PROMPTS).map(Number);

function sweepConfigs(): { configs: RunConfig[]; errors: string[] } {
  let json: unknown;
  try {
    json = JSON.parse($<HTMLTextAreaElement>("sweep").value || "[]");
  } catch (err) {
    return { configs: [], errors: [`not JSON: ${String(err)}`] };
  }
  return parseSweep(json, HARNESS_RULES, promptVersions(), { referencesAvailable: REFS_AVAILABLE });
}

function showCompare() {
  const records = sweepStore.list();
  window.__harness.sweep = { running: window.__harness.sweep?.running ?? false, records };
  const md = records.length ? compareMarkdown(records, thresholdFor) : "No saved sweep configs yet.";
  $<HTMLTextAreaElement>("compare").value = md;
  const options = records.map((r, i) => `<option value="${i}">${esc(r.config.label)} (${esc(r.date.slice(5, 16))})</option>`).join("");
  $("cheap").innerHTML = options;
  $("better").innerHTML = options;
}

/** Offline: cheap model first, better model on doubt, per band; and the best record per rule. */
function simulate() {
  const records = sweepStore.list();
  const cheap = records[Number($<HTMLSelectElement>("cheap").value)];
  const better = records[Number($<HTMLSelectElement>("better").value)];
  if (!cheap || !better || cheap === better) return ($<HTMLTextAreaElement>("cascade").value = "Pick two different saved records.");
  const bands = bandSweep(cheap, better, thresholdFor);
  const best = perRuleBest(records.filter((r) => r.complete), thresholdFor);
  $<HTMLTextAreaElement>("cascade").value = [
    `Handoff ${cheap.config.label} → ${better.config.label} (app column, all rows):`,
    "",
    "| doubt band | correct | $ total |",
    "|---|---|---|",
    ...bands.map((b) => `| ${b.band[0]}–${b.band[1]} | ${b.correct} | $${b.costUsd.toFixed(4)} |`),
    "",
    compareMarkdown([cheap, ...BANDS.map((band) => simulateHandoff(cheap, better, band)), better], thresholdFor),
    "",
    "Best complete record per rule (most app-correct clips, cheaper on a tie):",
    "",
    ...Object.entries(best).map(([rule, label]) => `- ${rule}: ${label}`),
  ].join("\n");
}

function planSweep(): RunConfig[] | null {
  const { configs, errors } = sweepConfigs();
  if (errors.length) {
    $("sweepStatus").innerHTML = `<span class="bad">${errors.map(esc).join("<br>")}</span>`;
    return null;
  }
  const calls = configs.map((c) => planJobs(clips, c.rules, c.repeats, c.frames).length);
  const deadline = onQuota ? ` Quota closes ${new Date(QUOTA_ENDS_MS).toLocaleString()} (Mon 2026-11-23 23:59 PT).` : "";
  $("sweepStatus").innerHTML =
    `${configs.length} configs, ${calls.reduce((a, b) => a + b, 0)} calls: ` +
    configs.map((c, i) => `${esc(c.label)} (${calls[i]})`).join(", ") +
    `.${deadline}`;
  return configs;
}

async function runSweep() {
  const configs = planSweep();
  if (!configs?.length) return;
  if (!onQuota && !confirm("Not on the quota project: this sweep spends P06's capped budget. Run anyway?")) return;
  begin();
  window.__harness.sweep = { running: true, records: sweepStore.list() };
  try {
    for (const [i, cfg] of configs.entries()) {
      if (stopRequested) break;
      const rec = await runConfig(cfg, (_rows, cost, msg) => {
        if (msg) $("sweepStatus").textContent = `Config ${i + 1} of ${configs.length}. ${msg} ($${cost.toFixed(4)} so far)`;
      });
      sweepStore.save({ config: rec.config, date: rec.date, complete: rec.complete, rows: rec.rows, costUsd: rec.costUsd, ...(rec.error ? { error: rec.error } : {}) });
      showCompare();
      if (rec.error === "quota closed") break;
    }
    $("sweepStatus").textContent += stopRequested ? " Sweep stopped." : " Sweep done.";
  } catch (err) {
    $("sweepStatus").innerHTML = `<span class="bad">Sweep failed: ${esc(String(err))}</span>`;
  } finally {
    window.__harness.sweep = { running: false, records: sweepStore.list() };
    end();
  }
}

for (const name of Object.keys(PRESETS) as (keyof typeof PRESETS)[])
  $(`preset-${name}`).addEventListener("click", () => {
    $<HTMLTextAreaElement>("sweep").value = JSON.stringify(PRESETS[name], null, 1);
    planSweep();
  });
$("planSweep").addEventListener("click", () => void planSweep());
$("simulate").addEventListener("click", () => void simulate());
$("report").addEventListener("click", () => ($<HTMLTextAreaElement>("reportOut").value = reportMarkdown(sweepStore.list(), thresholdFor)));
$("runSweep").addEventListener("click", () => void runSweep());
$("copyCompare").addEventListener("click", () => void navigator.clipboard?.writeText($<HTMLTextAreaElement>("compare").value).catch(() => {}));
$("downloadSweep").addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(sweepStore.list(), null, 1)], { type: "application/json" }));
  a.download = `sweep-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  a.click();
});
$("saveSweep").addEventListener("click", async () => {
  const name = `sweep-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  const res = await fetch(`/save/${name}`, { method: "POST", body: JSON.stringify(sweepStore.list(), null, 1) });
  $("sweepStatus").textContent = await res.text();
});
$("clearSweep").addEventListener("click", () => {
  if (!confirm("Delete every saved sweep config from this browser? Download them first if you need them.")) return;
  sweepStore.clear();
  showCompare();
});
showCompare();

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
