// P06's live-call budget: the owner capped all P06 tuning at $1.50 (2026-11-18).
// The running total lives in localStorage, re-read on every use so several tabs share
// it; it falls back to memory. An unreadable stored total counts as the cap (fail closed).
export type Budget = { capUsd: number; spentUsd(): number; add(usd: number): void; canAfford(estUsd: number): boolean };

export const P06_CAP_USD = 1.5;
export const P06_KEY = "hearthguard.p06.spentUsd";
// Spend on the Sprint 2 quota project (free, uncapped); kept apart from P06's total.
export const QUOTA_KEY = "hearthguard.quota.spentUsd";

export function createBudget(
  storage: Pick<Storage, "getItem" | "setItem"> | null,
  capUsd = P06_CAP_USD,
  key = P06_KEY,
): Budget {
  let mem = 0;
  let useStorage = storage !== null;

  const read = (): number => {
    if (!useStorage) return mem;
    try {
      const raw = storage!.getItem(key);
      if (raw === null) return 0;
      const v = Number(raw);
      return Number.isFinite(v) && v >= 0 ? v : capUsd;
    } catch {
      useStorage = false;
      return mem;
    }
  };

  const budget: Budget = {
    capUsd,
    spentUsd: read,
    add(usd) {
      if (!Number.isFinite(usd) || usd < 0) return;
      const next = read() + usd;
      mem = next;
      if (!useStorage) return;
      try {
        storage!.setItem(key, String(next));
      } catch {
        useStorage = false;
      }
    },
    canAfford: (est) => read() + est <= capUsd,
  };
  mem = read();
  return budget;
}
