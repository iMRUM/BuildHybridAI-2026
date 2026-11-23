// Text eval page (P48): runs the rule-writer and digest/Ask cases on Nano and cloud models,
// grades them, and reports pass rates, judge scores, cost per answer and latency.
import { getAI, GoogleAIBackend } from "firebase/ai";
import { app } from "../../../web/src/firebase/app";
import { ENV } from "../../../web/src/firebase/config";
import { createTextAssistant, type TextAssistant } from "../../../web/src/inference/text/assistant";
import { createTextTally } from "../../../web/src/inference/text/tally";
import { nanoAvailability } from "../../../web/src/inference/router/deviceModel";
import homesJson from "../cases/homes.json";
import logsJson from "../cases/logs.json";
import rulesJson from "../cases/rules.json";
import { NOW_MS, validateAll, type Home, type LogCase, type RuleCase } from "./cases";
import { JUDGE_MODEL } from "./judge";
import { PRICES, PRICES_CHECKED } from "./pricing";
import { disagreements, summarize, toMarkdown, type CaseResult } from "./report";
import { cloudAllowed, estimateRun, runCase, type RunItem } from "./run";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const homes = homesJson as Home[];
const rules = rulesJson as RuleCase[];
const logs = logsJson as LogCase[];
const homeById = new Map(homes.map((h) => [h.id, h]));
const errors = validateAll(rules, logs, homes);

// The eval's own tally, so the app's on-device/cloud counter is not touched.
const tally = createTextTally();
// Regular (cached) App Check tokens: a limited-use token per call hits the token exchange's
// rate limit (HTTP 429) within a few hundred calls. This is a local dev page, never deployed.
const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: false });
const assistantFor = (model: string | null): TextAssistant =>
  model === null
    ? createTextAssistant({ ai, cloudModel: () => "gemini-3.5-flash-lite", forcedCloud: false, mode: "device", tally })
    : createTextAssistant({ ai, cloudModel: () => model, forcedCloud: true, mode: "cloud", tally });
const judge = createTextAssistant({ ai, cloudModel: () => JUDGE_MODEL, forcedCloud: true, mode: "cloud", temperature: 0, tally });

type Target = { name: string; model: string | null };
const TARGETS: Target[] = [{ name: "nano", model: null }, ...Object.keys(PRICES).map((m) => ({ name: m, model: m }))];

const state: { results: CaseResult[]; running: boolean; stop: boolean } = { results: [], running: false, stop: false };
declare global {
  interface Window {
    __texteval: unknown;
  }
}
/** Writes a run into tools/texteval/results/ through the dev server (vite.config.ts "save-results"). */
async function saveToRepo(name: string, results: CaseResult[] = state.results): Promise<string> {
  const body = JSON.stringify({ savedAt: new Date().toISOString(), env: ENV.name, nowMs: NOW_MS, pricesChecked: PRICES_CHECKED, judgeModel: JUDGE_MODEL, results }, null, 1);
  const res = await fetch(`/save?name=${encodeURIComponent(name)}`, { method: "POST", body });
  return `${res.status} ${await res.text()}`;
}
const report = (results: CaseResult[]) => {
  const md = toMarkdown(summarize(results), { date: new Date().toISOString().slice(0, 10), pricesChecked: PRICES_CHECKED, judgeModel: JUDGE_MODEL });
  const cloud = [...new Set(results.map((r) => r.target))].filter((t) => t !== "nano");
  const dis = results.some((r) => r.target === "nano") ? cloud.map((t) => `nano vs ${t}: ${disagreements(results, "nano", t).join(", ") || "none"}`) : [];
  return `${md}\n\nDisagreements: ${dis.join("; ") || "none"}`;
};
window.__texteval = {
  env: ENV.name,
  targets: TARGETS,
  get lastRun() {
    return state.results;
  },
  cases: { rules, logs, homes },
  saveToRepo,
  report,
};

function selectedTargets(): Target[] {
  return TARGETS.filter((t) => ($(`t-${t.name}`) as HTMLInputElement).checked);
}

function selectedItems(): RunItem[] {
  const suite = ($("suite") as HTMLSelectElement).value;
  const only = new Set(($("only") as HTMLInputElement).value.split(",").map((s) => s.trim()).filter(Boolean));
  const keep = (id: string) => only.size === 0 || only.has(id);
  const items: RunItem[] = [];
  if (suite !== "logs") for (const c of rules) if (keep(c.id)) items.push({ suite: "rules", c, home: homeById.get(c.home)! });
  if (suite !== "rules") for (const c of logs) if (keep(c.id)) items.push({ suite: "logs", c });
  return items;
}

const num = (id: string) => Math.max(1, Math.min(3, Number(($(id) as HTMLInputElement).value) || 1));

function guard(targets: Target[]): string | null {
  if (errors.length) return `Cases are invalid: ${errors.slice(0, 3).join("; ")}`;
  const usesCloud = targets.some((t) => t.model !== null) || (($("judge") as HTMLInputElement).checked && targets.length > 0);
  if (!usesCloud) return null;
  const ok = cloudAllowed(ENV.name, Date.now(), ($("mainOk") as HTMLInputElement).checked);
  return ok.ok ? null : ok.reason;
}

function dryRun() {
  const targets = selectedTargets();
  const items = selectedItems();
  const counts = { rules: items.filter((i) => i.suite === "rules").length, logs: items.filter((i) => i.suite === "logs").length };
  const useJudge = ($("judge") as HTMLInputElement).checked;
  let calls = 0;
  let usd = 0;
  for (const t of targets) {
    const e = estimateRun([t], counts, { repeats: t.model === null ? num("nanoRepeats") : num("repeats"), judge: useJudge });
    calls += e.calls;
    usd += e.usd;
  }
  const blocked = guard(targets);
  $("status").textContent = `${targets.length} targets × ${items.length} cases → about ${calls} calls, estimated $${usd.toFixed(4)}${blocked ? `. Blocked: ${blocked}` : "."}`;
  ($("run") as HTMLButtonElement).disabled = !!blocked || targets.length === 0 || items.length === 0;
}

function renderRow(r: CaseResult) {
  const failed = r.checks.filter((c) => !c.pass).map((c) => `${c.name}${c.detail ? ` (${c.detail})` : ""}`);
  const j = r.judge ? (r.judge.ok ? `${r.judge.faithful}/${r.judge.complete} ${r.judge.issue}` : r.judge.error) : "";
  const tr = document.createElement("tr");
  tr.innerHTML = `<td>${esc(r.target)}</td><td>${esc(r.caseId)}</td><td class="${r.pass ? "good" : "bad"}">${r.pass ? "pass" : r.error ? "error" : "fail"}</td><td>${esc(r.error ?? failed.join("; "))}</td><td>${esc(j)}</td><td class="ans">${esc(r.answer)}</td>`;
  $("rows").appendChild(tr);
}

function renderReport() {
  const summaries = summarize(state.results);
  const md = toMarkdown(summaries, { date: new Date().toISOString().slice(0, 10), pricesChecked: PRICES_CHECKED, judgeModel: JUDGE_MODEL });
  const cloud = [...new Set(state.results.map((r) => r.target))].filter((t) => t !== "nano");
  const dis = state.results.some((r) => r.target === "nano") ? cloud.map((t) => `nano vs ${t}: ${disagreements(state.results, "nano", t).join(", ") || "none"}`) : [];
  $("report").innerHTML = `<pre>${esc(md)}</pre>`;
  $("disagree").textContent = dis.join(" · ") || "–";
  ($("md") as HTMLTextAreaElement).value = `${md}\n\nDisagreements: ${dis.join("; ") || "none"}`;
}

async function run() {
  const targets = selectedTargets();
  const items = selectedItems();
  const blocked = guard(targets);
  if (blocked) return void ($("status").textContent = blocked);
  state.running = true;
  state.stop = false;
  state.results = [];
  $("rows").innerHTML = "";
  for (const id of ["run", "dry"]) ($(id) as HTMLButtonElement).disabled = true;
  ($("stop") as HTMLButtonElement).disabled = false;
  const useJudge = ($("judge") as HTMLInputElement).checked;
  const total = targets.reduce((a, t) => a + items.length * (t.model === null ? num("nanoRepeats") : num("repeats")), 0);
  let done = 0;
  outer: for (const t of targets) {
    if (t.model === null) {
      const avail = await nanoAvailability();
      if (avail !== "available") {
        $("status").textContent = `Nano ${avail}; skipping the nano target.`;
        continue;
      }
    }
    const assistant = assistantFor(t.model);
    const repeats = t.model === null ? num("nanoRepeats") : num("repeats");
    for (let rep = 0; rep < repeats; rep++)
      for (const item of items) {
        if (state.stop) break outer;
        // Re-check the cut-off before every cloud call, not just at the start.
        if ((t.model !== null || useJudge) && guard([t])) {
          $("status").textContent = `Stopped: ${guard([t])}`;
          break outer;
        }
        const r = await runCase(assistant, t.name, item, { now: NOW_MS, judge: useJudge ? judge : undefined, priceModel: t.model ?? undefined });
        state.results.push(r);
        renderRow(r);
        done++;
        $("status").textContent = `${done}/${total}: ${t.name} ${item.c.id} ${r.pass ? "pass" : r.error ? `error: ${r.error}` : "fail"}`;
        if (done % 10 === 0) renderReport();
      }
  }
  renderReport();
  state.running = false;
  for (const id of ["run", "dry", "copy", "download"]) ($(id) as HTMLButtonElement).disabled = false;
  ($("stop") as HTMLButtonElement).disabled = true;
}

function download() {
  const blob = new Blob([JSON.stringify({ date: new Date().toISOString(), env: ENV.name, nowMs: NOW_MS, results: state.results }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  const names = [...new Set(state.results.map((r) => r.target))].join("+");
  a.download = `texteval-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}-${names}.json`;
  a.click();
}

function init() {
  $("env").textContent = `Firebase project: ${ENV.name}${ENV.name === "quota" ? " (free until Sun 2026-11-22 23:59 PT (Mon 00:00 PT))" : " (judged project: cloud runs need the box ticked)"}. Prices checked ${PRICES_CHECKED}.`;
  $("cases").textContent = errors.length ? `Invalid cases: ${errors.join("; ")}` : `${rules.length} rule-writer cases, ${logs.length} digest/Ask cases.`;
  $("targets").innerHTML = TARGETS.map((t) => `<label><input type="checkbox" id="t-${t.name}" ${t.name === "nano" || t.name === "gemini-3.5-flash-lite" ? "checked" : ""}/> ${esc(t.name)}</label>`).join("");
  $("dry").onclick = dryRun;
  $("run").onclick = () => void run();
  $("stop").onclick = () => (state.stop = true);
  $("copy").onclick = () => void navigator.clipboard.writeText(($("md") as HTMLTextAreaElement).value);
  $("download").onclick = download;
  for (const el of document.querySelectorAll("input, select")) el.addEventListener("change", () => (($("run") as HTMLButtonElement).disabled = true));
}

init();
