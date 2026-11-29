// node shots.mjs <outDir> <theme light|dark|system-dark|system-light> [baseUrl]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const [out, theme, base = "http://localhost:5190"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.HOME + "/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome" });
const scheme = theme.startsWith("system-") ? theme.slice(7) : theme;
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
if (!theme.startsWith("system-")) {
  await ctx.addInitScript((t) => {
    try { localStorage.setItem("hearthguard.theme", t); } catch {}
  }, theme);
}
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const shot = async (name, opts = {}) => {
  await page.waitForTimeout(opts.wait ?? 1500);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: opts.full ?? false });
  console.log("shot", name, page.url());
};

await page.goto(`${base}/signin`);
await shot("signin");
await page.getByRole("button", { name: "Try the demo" }).click();
await page.waitForURL((u) => !u.pathname.startsWith("/signin"), { timeout: 30000 });
await shot("after-demo", { wait: 3000 });
await page.goto(`${base}/`);
await shot("picker", { full: true });
await page.goto(`${base}/demo/cameras`);
await shot("demo-cameras", { full: true });
await page.getByRole("button", { name: /^Start with/ }).click();
await page.waitForURL((u) => u.pathname === "/hub", { timeout: 30000 });
await shot("hub", { wait: 12000 });
await shot("hub-full", { full: true, wait: 100 });
await page.getByRole("button", { name: "Menu" }).click();
await shot("hub-menu", { wait: 500 });
await page.keyboard.press("Escape");
for (const name of ["Rules"]) {
  const b = page.getByRole("button", { name, exact: true });
  if (await b.count()) {
    await b.first().click();
    await shot("hub-rules", { wait: 1200 });
    await page.keyboard.press("Escape");
  }
}
await page.goto(`${base}/alerts`);
await shot("alerts", { full: true, wait: 2500 });
const first = page.locator("a[href^='/alerts/']").first();
if (await first.count()) {
  await first.click();
  await shot("alert-detail", { full: true, wait: 2500 });
}
await page.goto(`${base}/node`);
await shot("node", { full: true });
await page.goto(`${base}/household`);
await shot("household", { full: true });
await page.goto(`${base}/join/x/y`);
await shot("join", { full: true });

await page.setViewportSize({ width: 412, height: 915 });
for (const [name, path] of [["phone-alerts", "/alerts"], ["phone-node", "/node"], ["phone-picker", "/"], ["phone-hub", "/hub"]]) {
  await page.goto(`${base}${path}`);
  await shot(name, { full: true, wait: name === "phone-hub" ? 5000 : 2000 });
}
console.log("errors", JSON.stringify(errors));
await browser.close();
