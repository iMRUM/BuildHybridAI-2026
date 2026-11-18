// P06's live-call budget: the owner capped all P06 tuning at $1.50 (2026-11-18).
// The running total survives page reloads via localStorage; it falls back to memory.
export type Budget = { capUsd: number; spentUsd(): number; add(usd: number): void; canAfford(estUsd: number): boolean };

export const P06_CAP_USD = 1.5;
const KEY = "hearthguard.p06.spentUsd";

export function createBudget(storage: Pick<Storage, "getItem" | "setItem"> | null, capUsd = P06_CAP_USD): Budget {
  let mem = 0;
  try {
    const v = Number(storage?.getItem(KEY) ?? 0);
    mem = Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    mem = 0;
  }
  return {
    capUsd,
    spentUsd: () => mem,
    add(usd) {
      mem += usd;
      try {
        storage?.setItem(KEY, String(mem));
      } catch {
        // keep the in-memory total
      }
    },
    canAfford: (est) => mem + est <= capUsd,
  };
}
