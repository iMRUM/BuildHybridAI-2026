// Test helpers: minimal valid cases (not used by the page).
import type { Case, Outcome } from "./cases";

export function mkCase(id: string, expect: Outcome, split: "tune" | "holdout" = "tune", over: Partial<Case> = {}): Case {
  return {
    id,
    split,
    expect,
    tag: "t",
    speech: [{ text: "I'm fine", voice: "Kore", style: "Say calmly:", atMs: 1000 }],
    mix: { speechGainDb: 0, room: "small", noiseDb: -50 },
    ...over,
  };
}

/** 36 tune (12 per outcome) + 12 holdout (4 per outcome). */
export function validSet(): Case[] {
  const out: Case[] = [];
  const outcomes: Outcome[] = ["ok", "needs-help", "no-answer"];
  for (const o of outcomes) {
    for (let i = 0; i < 12; i++) out.push(mkCase(`t-${o}-${i}`, o));
    for (let i = 0; i < 4; i++) out.push(mkCase(`h-${o}-${i}`, o, "holdout"));
  }
  return out;
}
