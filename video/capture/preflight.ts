// Checks the three filming profiles before a take (P19). Prints PASS/FAIL lines; exits 1 on any FAIL.
//   npx tsx capture/preflight.ts
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";
import { HOSTED, launch, type Role } from "./browser";

type Check = { ok: boolean; line: string };

export function redactWords(): string[] {
  const p = join(__dirname, "..", "redact.json");
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as string[]) : [];
}

/** Lines of `text` that contain a redacted word or an email address (case-insensitive). */
export function leaks(text: string, words: string[]): string[] {
  const lower = text.toLowerCase();
  const hits = words.filter((w) => w && lower.includes(w.toLowerCase()));
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(text)) hits.push("email address");
  return hits;
}

async function textOf(role: Role, path: string): Promise<{ text: string; nano?: string }> {
  const ctx = await launch(role);
  const page: Page = ctx.pages()[0] ?? (await ctx.newPage());
  await page.goto(HOSTED + path);
  await page.waitForTimeout(7000);
  const text = await page.innerText("body");
  const nano =
    role === "hub"
      ? await page.evaluate(async () => {
          const LM = (globalThis as { LanguageModel?: { availability: (o?: unknown) => Promise<string> } }).LanguageModel;
          return LM ? LM.availability({ expectedInputs: [{ type: "text" }, { type: "image" }] }) : "missing";
        })
      : undefined;
  await ctx.close();
  return { text, nano };
}

async function main() {
  const words = redactWords();
  const checks: Check[] = [];
  const hub = await textOf("hub", "/hub");
  checks.push({ ok: !/Try the demo|Sign in/.test(hub.text.slice(0, 400)), line: "hub signed in (not guest)" });
  checks.push({ ok: hub.nano === "available", line: `hub on-device model: ${hub.nano}` });
  const house = await textOf("hub", "/household");
  checks.push({ ok: /Backup/.test(house.text) && /Sam/.test(house.text), line: "backup contact Sam is a member" });
  for (const role of ["main", "backup"] as const) {
    const a = await textOf(role, "/alerts");
    checks.push({ ok: /Alerts are on for this device/.test(a.text), line: `${role}: alerts on` });
    checks.push({ ok: leaks(a.text, words).length === 0, line: `${role}: no real names (${leaks(a.text, words).join(", ") || "clean"})` });
  }
  for (const [n, t] of [["hub", hub.text], ["household", house.text]] as const) {
    checks.push({ ok: leaks(t, words).length === 0, line: `${n}: no real names (${leaks(t, words).join(", ") || "clean"})` });
  }
  for (const c of checks) console.log(`${c.ok ? "PASS" : "FAIL"} ${c.line}`);
  process.exit(checks.every((c) => c.ok) ? 0 : 1);
}

if (require.main === module) main();
