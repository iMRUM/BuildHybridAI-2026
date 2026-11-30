// One-time filming setup (P19 Task 3): invite the backup, pair the main phone, turn alerts on.
//   npx tsx capture/setup.ts
// Prints each step and the final text of the household and both alerts screens.
import type { BrowserContext, Page } from "playwright";
import { HOSTED, launch } from "./browser";

async function page(ctx: BrowserContext): Promise<Page> {
  return ctx.pages()[0] ?? ctx.newPage();
}

async function enableAlerts(p: Page, who: string) {
  await p.goto(HOSTED + "/alerts");
  await p.waitForTimeout(4000);
  const btn = p.getByRole("button", { name: "Enable alerts" });
  if (await btn.isVisible().catch(() => false)) {
    await btn.click();
    await p.getByText(/Alerts are on for this device|Couldn't enable alerts|blocked/).waitFor({ timeout: 30000 });
  }
  console.log(`${who} alerts:`, (await p.innerText("main")).split("\n").filter((l) => /Alerts are on|Couldn't|blocked|can't receive/.test(l)).join(" | ") || "(no push line)");
}

async function main() {
  const hubCtx = await launch("hub", { position: { x: 0, y: 0 } });
  const hub = await page(hubCtx);

  const onlyMain = process.argv.includes("--main-only");
  // Backup contact invite.
  if (!onlyMain) {
  await hub.goto(HOSTED + "/household");
  await hub.getByRole("button", { name: "Invite a backup contact" }).click();
  const invite = (await hub.locator("button[data-link]").first().getAttribute("data-link", { timeout: 20000 }))!;
  console.log("invite link minted");

  const backupCtx = await launch("backup", { position: { x: 1000, y: 0 } });
  const backup = await page(backupCtx);
  await backup.goto(invite);
  const accept = backup.getByRole("button", { name: "Accept" });
  await accept.or(backup.getByRole("alert")).or(backup.getByText(/already|member/i)).first().waitFor({ timeout: 30000 });
  if (await accept.isVisible().catch(() => false)) {
    await accept.click();
    await backup.waitForTimeout(6000);
  }
  console.log("backup after join:", (await backup.innerText("body")).slice(0, 300).replace(/\n+/g, " | "));
  await enableAlerts(backup, "backup");
  await backupCtx.close();
  }

  // Main contact phone: the hub's pairing link signs it in as the owner.
  await hub.goto(HOSTED + "/hub");
  await hub.getByRole("button", { name: "Add a camera" }).first().click();
  await hub.getByRole("button", { name: /A phone/ }).click();
  await hub.locator('input[name="sourceName"]').fill("Pairing");
  await hub.locator('input[name="room"]').fill("Pairing");
  await hub.getByRole("button", { name: "Add camera" }).click();
  await hub.getByRole("button", { name: "Copy link" }).click({ timeout: 30000 });
  const pairing = await hub.evaluate(() => navigator.clipboard.readText());
  console.log("pairing link minted");
  const mainCtx = await launch("main", { position: { x: 1500, y: 0 } });
  const main = await page(mainCtx);
  await main.goto(pairing);
  await main.waitForTimeout(8000);
  console.log("main after pairing:", main.url().replace(/code=[^&]+/, "code=…"));
  await enableAlerts(main, "main");
  await hub.getByRole("button", { name: /Done|Cancel|Close/ }).first().click().catch(() => {});

  await hub.goto(HOSTED + "/household");
  await hub.waitForTimeout(4000);
  console.log("household:", (await hub.innerText("main")).slice(0, 800).replace(/\n+/g, " | "));
  await Promise.all([hubCtx.close(), mainCtx.close()]);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
