// Voice eval page (P49). Spec: docs/superpowers/specs/2026-11-21-p49-voice-eval-design.md
import { getAI, GoogleAIBackend } from "firebase/ai";
import { app } from "../../../web/src/firebase/app";
import { ENV } from "../../../web/src/firebase/config";
import { classifyClip } from "../../../web/src/checkin/cloudCheckin";
import { oneLine, toOutcome } from "../../../web/src/checkin/session";
import { blobToBase64 } from "../../../web/src/inference/router/blob";
import { clipRel, validateCases, type Case, type Split } from "./cases";
import { evalSynth, recordingCall } from "./cloud";
import { withRetry } from "./retry";
import { callsAllowed } from "./guard";
import { encodeOpus, renderCase } from "./mix";
import { PRICES_CHECKED, usageCostUsd } from "./pricing";
import { toMarkdown } from "./report";
import type { Run } from "./score";
import { runVoices } from "./voicesPage";

const CAP_USD = 5;
/** ?billed=1 allows calls on the billed main project (P98). */
const BILLED = new URLSearchParams(location.search).get("billed") === "1";
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const logEl = $("log");
export function log(m: string) {
  logEl.textContent += `${new Date().toISOString().slice(11, 19)} ${m}\n`;
  logEl.scrollTop = logEl.scrollHeight;
  console.info(`[voiceeval] ${m}`);
}

// Ordinary (cached) App Check tokens: the app's limited-use tokens hit the token exchange's rate limit (429) in a burst.
const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: false });

let spent = 0;
let stopFlag = false;
export function spend(usd: number) {
  spent += usd;
  $("spend").textContent = `Spent this page session: $${spent.toFixed(4)} (cap $${CAP_USD})`;
}
/** Throws when calls must not go out (wrong project, quota over, cap, Stop). */
export function guard() {
  const g = callsAllowed(ENV.name, new Date(), BILLED);
  if (!g.ok) throw new Error(`calls refused: ${g.why}`);
  if (spent >= CAP_USD) throw new Error(`calls refused: $${CAP_USD} cap reached`);
  if (stopFlag) throw new Error("stopped");
}

const state = { cases: [] as Case[], runs: [] as Run[], lastMd: "", lastName: "" };
(window as unknown as { __voiceeval: unknown }).__voiceeval = state;

const repo = (rel: string) => `/repo/tools/voiceeval/${rel}`;
async function save(rel: string, body: Blob | string) {
  const r = await fetch(`/save/tools/voiceeval/${rel}`, { method: "POST", body });
  if (!r.ok) throw new Error(`save ${rel}: ${r.status}`);
}
export { save };

async function loadCases() {
  const r = await fetch(repo("cases/cases.json"));
  state.cases = validateCases(await r.json());
  const g = callsAllowed(ENV.name, new Date(), BILLED);
  $("env").innerHTML =
    `Project <b>${ENV.firebaseConfig.projectId}</b> (${ENV.name}). ${state.cases.length} cases. ` +
    (g.ok ? '<span class="good">Calls allowed.</span>' : `<span class="bad">Calls refused: ${g.why}</span>`);
}

async function hasFile(rel: string) {
  const r = await fetch(repo(rel), { method: "GET" });
  return r.ok && (await r.blob()).size > 0;
}

/** Runs `fn` over items with at most `n` at once. */
async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length && !stopFlag) await fn(items[i++]);
  }));
}

const synth = evalSynth(ai, spend, guard);

async function generate() {
  stopFlag = false;
  const todo: Case[] = [];
  for (const c of state.cases) if (!(await hasFile(clipRel(c)))) todo.push(c);
  log(`generate: ${todo.length} missing of ${state.cases.length}`);
  let done = 0, failed = 0;
  await pool(todo, 4, async (c) => {
    try {
      guard();
      const buf = await renderCase(c, async (t, v, s) => (await synth(t, v, s)).wav);
      const blob = await encodeOpus(buf);
      await save(clipRel(c), blob);
      done++;
      log(`generated ${c.id} (${c.tag}) ${(blob.size / 1024).toFixed(1)} KB`);
    } catch (e) {
      failed++;
      log(`generation failed ${c.id}: ${e instanceof Error ? e.message : e}`);
    }
    $("genStatus").textContent = `${done} generated, ${failed} failed, of ${todo.length}`;
  });
}

async function classify() {
  stopFlag = false;
  const models = [...document.querySelectorAll<HTMLInputElement>(".model:checked")].map((x) => x.value);
  const repeats = Number($<HTMLInputElement>("repeats").value) || 1;
  const split = $<HTMLSelectElement>("split").value as Split;
  const only = $<HTMLInputElement>("only").value.split(",").map((s) => s.trim()).filter(Boolean);
  const cases = state.cases.filter((c) => c.split === split && (only.length === 0 || only.includes(c.id)));
  const clips = new Map<string, { mimeType: string; data: string }>();
  for (const c of cases) {
    const r = await fetch(repo(clipRel(c)));
    if (r.ok) clips.set(c.id, { mimeType: "audio/webm;codecs=opus", data: await blobToBase64(await r.blob()) });
    else log(`no clip for ${c.id}: generate first (it will show as missing)`);
  }
  const jobs = cases.filter((c) => clips.has(c.id)).flatMap((c) => models.flatMap((m) => Array.from({ length: repeats }, () => ({ c, m }))));
  const runs: Run[] = [];
  log(`classify: ${jobs.length} calls (${cases.length} cases × ${models.length} models × ${repeats})`);
  await pool(jobs, 4, async ({ c, m }) => {
    try {
      guard();
    } catch (e) {
      log(String(e instanceof Error ? e.message : e));
      stopFlag = true;
      return;
    }
    let cost = 0;
    const call = recordingCall(ai, (u, model) => {
      cost = usageCostUsd(u, model);
      spend(cost);
    });
    const t0 = performance.now();
    let run: Run;
    try {
      const reply = await withRetry(() => classifyClip(call, clips.get(c.id)!, m), { guard });
      const heard = oneLine(reply.heard);
      const outcome = toOutcome(reply.outcome, heard);
      run = { caseId: c.id, model: m, outcome, heard: outcome === "no-answer" ? "" : heard, latencyMs: performance.now() - t0, costUsd: cost };
    } catch (e) {
      run = { caseId: c.id, model: m, outcome: "no-answer", heard: "", error: e instanceof Error ? e.message : String(e), latencyMs: performance.now() - t0, costUsd: cost };
    }
    runs.push(run);
    log(`${c.id} ${m}: ${run.outcome}${run.error ? ` (error: ${run.error})` : ""} "${run.heard}" [expect ${c.expect}]`);
  });
  state.runs = runs;
  const date = new Date().toISOString().slice(0, 10);
  state.lastMd = toMarkdown({ date, pricesChecked: PRICES_CHECKED, models, cases: state.cases, runs, split, note: $<HTMLInputElement>("note").value });
  state.lastName = `results/${date}-${split}-${new Date().toTimeString().slice(0, 5).replace(":", "")}.md`;
  $<HTMLTextAreaElement>("md").value = state.lastMd;
  log(`classify done: ${runs.length} runs`);
}

$("generate").onclick = () => void generate().catch((e) => log(`generate: ${e}`));
$("classify").onclick = () => void classify().catch((e) => log(`classify: ${e}`));
$("stop").onclick = () => (stopFlag = true);
$("save").onclick = () =>
  void save(state.lastName || `results/${new Date().toISOString().slice(0, 10)}-report.md`, state.lastMd)
    .then(() => log(`saved ${state.lastName}`))
    .catch((e) => log(`save: ${e}`));
$("voices").onclick = () => {
  stopFlag = false;
  void runVoices({ ai, guard, spend, log, save, synth }).then((md) => {
    state.lastMd = md;
    state.lastName = `results/${new Date().toISOString().slice(0, 10)}-voices.md`;
    $<HTMLTextAreaElement>("md").value = md;
  }).catch((e) => log(`voices: ${e}`));
};

void loadCases().catch((e) => log(`load: ${e}`));
