// Live smoke test for the Courier city game.
// Usage: node scripts/smoke-city.mjs <styleId> <eden|sana> <seconds> <outPrefix>
import { chromium, launchOptions } from "./pw.mjs";
import { installTurnRelay } from "./sandbox-net.mjs";
const [id = "anime", renderer = "eden", secs = "30", out = "city"] = process.argv.slice(2);
const browser = await chromium.launch(launchOptions());
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await installTurnRelay(page);
page.on("pageerror", (e) => console.log("pageerror:", e.message));
page.on("console", (m) => /\[eden\]|\[sana\]|refused/i.test(m.text()) && console.log("console:", m.text().slice(0, 300)));
await page.goto("http://localhost:3000/city", { waitUntil: "load" });
await page.waitForFunction(() => window.__city, null, { timeout: 60000 });
await page.waitForTimeout(6000);
const t0 = Date.now();
await page.evaluate(([id, renderer]) => window.__city.start(id, { autopilot: true, renderer }), [id, renderer]);
console.log("phase:", await page.evaluate(() => window.__city.phase()), `${(Date.now() - t0) / 1000}s`);
const n = Math.max(1, Math.round(Number(secs) / 10));
for (let i = 1; i <= n; i++) {
  await page.waitForTimeout((Number(secs) * 1000) / n);
  console.log(`t+${Math.round(i * Number(secs) / n)}s`, JSON.stringify(await page.evaluate(() => window.__city.state())));
  await page.screenshot({ path: `${out}-${i}.png` });
}
await page.evaluate(() => window.__city.end());
await browser.close();
