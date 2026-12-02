// Record a style reel: one live session, several styles back to back, each starting from the
// same opening shot. Logs when each world went live so the restart gaps can be cut out.
// Usage: node scripts/record-reel.mjs out.webm anime:10 storybook:7 ember:7 neon:7
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { chromium, launchOptions } from "./pw.mjs";
import { installTurnRelay } from "./sandbox-net.mjs";

const [out = "recordings/reel.webm", ...steps] = process.argv.slice(2);
const plan = steps.map((s) => ({ id: s.split(":")[0], secs: Number(s.split(":")[1] || 7) }));

const browser = await chromium.launch(launchOptions());
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await installTurnRelay(page);
page.on("pageerror", (e) => console.log("pageerror:", e.message));
await page.goto("http://localhost:3000/", { waitUntil: "load" });
await page.waitForFunction(() => window.__studio, null, { timeout: 60000 });
await page.waitForTimeout(6000);

const segments = [];
let t0 = 0;
for (const [i, step] of plan.entries()) {
  await page.evaluate((id) => window.__studio.enter(id, { autopilot: true }), step.id);
  if (i === 0) {
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__studio.startRecording());
    t0 = Date.now();
  }
  const live = (Date.now() - t0) / 1000;
  await page.evaluate((c) => window.__studio.caption(c), i === 0 ? "A Three.js blockout, repainted live" : "Same scene, new world");
  // Skip the first beat while the new world materialises.
  const from = i === 0 ? live : live + 1.6;
  await page.waitForTimeout((step.secs + (i === 0 ? 0 : 1.6)) * 1000);
  const to = (Date.now() - t0) / 1000;
  segments.push({ id: step.id, from: +from.toFixed(2), to: +to.toFixed(2) });
  console.log(step.id, segments.at(-1));
}
const dataUrl = await page.evaluate(async () => {
  const url = await window.__studio.stopRecording();
  const blob = await (await fetch(url)).blob();
  return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
});
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.from(dataUrl.split(",")[1], "base64"));
writeFileSync(out.replace(/\.webm$/, ".json"), JSON.stringify(segments, null, 2));
console.log("saved", out);
await page.evaluate(() => window.__studio.leave());
await browser.close();
