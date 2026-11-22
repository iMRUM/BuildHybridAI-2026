// Per-day ledger of every model call this browser makes (P50): kind, model, where, tokens, $.
// Kept in localStorage; read it from the console as `hearthguardCost` (see installCostConsole).
import { browserKV, localDay, type KV } from "../router/cap";
import { priceOrNull } from "./prices";

export type CostKind = "visual" | "audio" | "vision" | "checkin" | "digest" | "ask" | "ruleWriter" | "tts" | "text";
export type CostEntry = {
  at: number;
  kind: CostKind;
  model: string;
  where: "device" | "cloud";
  inputTokens: number;
  outputTokens: number;
  usd: number | null;
};
type KindTotal = { calls: number; inputTokens: number; outputTokens: number; usd: number };
export type CostSummary = { calls: number; cloudCalls: number; usd: number; byKind: Record<string, KindTotal> };

const KEY = "hearthguard.costLedger";
export const MAX_ENTRIES = 2000;

function load(atMs: number, kv: KV): CostEntry[] {
  try {
    const raw = JSON.parse(kv.get(KEY) ?? "null") as { day?: unknown; entries?: unknown } | null;
    if (raw && raw.day === localDay(atMs) && Array.isArray(raw.entries)) return raw.entries as CostEntry[];
  } catch {
    /* blocked or corrupt: start fresh */
  }
  return [];
}

let echo = false;

export function recordCost(e: Omit<CostEntry, "usd">, kv: KV = browserKV()): void {
  const usage = { inputTokens: e.inputTokens, outputTokens: e.outputTokens };
  const entry: CostEntry = { ...e, usd: e.where === "device" ? 0 : priceOrNull(usage, e.model) };
  const entries = [...load(e.at, kv), entry].slice(-MAX_ENTRIES);
  try {
    kv.set(KEY, JSON.stringify({ day: localDay(e.at), entries }));
  } catch {
    /* blocked storage: the ledger is best effort */
  }
  if (echo) console.info("[cost]", entry);
}

export function costEntries(atMs: number, kv: KV = browserKV()): CostEntry[] {
  return load(atMs, kv);
}

export function costSummary(atMs: number, kv: KV = browserKV()): CostSummary {
  const s: CostSummary = { calls: 0, cloudCalls: 0, usd: 0, byKind: {} };
  for (const e of load(atMs, kv)) {
    s.calls++;
    if (e.where === "cloud") s.cloudCalls++;
    const k = (s.byKind[e.kind] ??= { calls: 0, inputTokens: 0, outputTokens: 0, usd: 0 });
    k.calls++;
    k.inputTokens += e.inputTokens;
    k.outputTokens += e.outputTokens;
    k.usd += e.usd ?? 0;
    s.usd += e.usd ?? 0;
  }
  return s;
}

export function resetCost(kv: KV = browserKV()): void {
  try {
    kv.remove(KEY);
  } catch {
    /* ignored */
  }
}

/** `window.hearthguardCost` for measurement; `?costlog=1` also logs each call to the console. */
export function installCostConsole(): void {
  if (typeof window === "undefined") return;
  echo = new URLSearchParams(window.location.search).get("costlog") === "1";
  (window as unknown as { hearthguardCost: unknown }).hearthguardCost = {
    summary: () => costSummary(Date.now()),
    entries: () => costEntries(Date.now()),
    reset: () => resetCost(),
  };
}
