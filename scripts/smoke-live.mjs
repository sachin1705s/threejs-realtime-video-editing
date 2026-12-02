// Live smoke test: enter a style with autopilot on, take screenshots, print EdenLive state.
// Usage: node scripts/smoke-live.mjs <styleId> <seconds> <outPrefix>
import { chromium, launchOptions } from "./pw.mjs";
import { installTurnRelay } from "./sandbox-net.mjs";
const [id = "storybook", secs = "20", out = "smoke"] = process.argv.slice(2);
const browser = await chromium.launch(launchOptions());
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await installTurnRelay(page);
page.on("pageerror", (e) => console.log("pageerror:", e.message));
page.on("console", (m) => /\[eden\]|refused|Error/i.test(m.text()) && console.log("console:", m.text().slice(0, 300)));
await page.goto("http://localhost:3000/", { waitUntil: "load" });
await page.waitForFunction(() => window.__studio, null, { timeout: 60000 });
await page.waitForTimeout(5000);
const t0 = Date.now();
await page.evaluate((id) => window.__studio.enter(id, { autopilot: true }), id);
console.log("phase after enter:", await page.evaluate(() => window.__studio.phase()), `${(Date.now() - t0) / 1000}s`);
const n = Math.max(1, Math.round(Number(secs) / 10));
for (let i = 1; i <= n; i++) {
  await page.waitForTimeout((Number(secs) * 1000) / n);
  const st = await page.evaluate(() => { const s = window.__studio.eden(); return s && { chunks: s.chunks, seconds: s.seconds, started: s.started, paused: s.paused, source: s.source }; });
  console.log(`t+${i * (Number(secs) / n)}s`, JSON.stringify(st), "score", await page.evaluate(() => window.__studio.score()));
  await page.screenshot({ path: `${out}-${i}.png` });
}
await page.evaluate(() => window.__studio.leave());
await browser.close();
