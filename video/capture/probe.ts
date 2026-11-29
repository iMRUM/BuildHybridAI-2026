// Prints what a filming profile sees: page text and on-device model availability.
//   npx tsx capture/probe.ts hub [/path]
import { HOSTED, launch, type Role } from "./browser";

async function main() {
  const role = (process.argv[2] ?? "hub") as Role;
  const path = process.argv[3] ?? "/hub";
  const ctx = await launch(role);
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  await page.goto(HOSTED + path);
  await page.waitForTimeout(8000);
  const nano = await page.evaluate(async () => {
    const LM = (globalThis as { LanguageModel?: { availability: (o?: unknown) => Promise<string> } }).LanguageModel;
    if (!LM) return "no LanguageModel";
    try {
      return await LM.availability({ expectedInputs: [{ type: "text" }, { type: "image" }], expectedOutputs: [{ type: "text", languages: ["en"] }] });
    } catch (e) {
      return "error " + String(e);
    }
  });
  console.log("url:", page.url());
  console.log("nano:", nano);
  console.log("text:", (await page.innerText("body")).slice(0, 1500));
  await ctx.close();
}
main();
