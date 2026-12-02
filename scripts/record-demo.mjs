// Record a demo clip in a real browser session (live, uses your Reactor key).
// Usage: node scripts/record-demo.mjs village <styleId> <out.webm> [morphTimes...]
//        node scripts/record-demo.mjs city <styleId> <out.webm> [morphTimes...]
// morphTimes: seconds into the recording at which to apply morph 0, 1, … (e.g. 10 20).
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { chromium, launchOptions } from "./pw.mjs";
import { installTurnRelay } from "./sandbox-net.mjs";

const [which = "village", id = "anime", out = "recordings/demo.webm", ...rest] = process.argv.slice(2);
const total = Number((rest.find((a) => a.startsWith("--length=")) || "--length=30").split("=")[1]);
const morphs = rest.filter((a) => !a.startsWith("--")).map(Number);
const api = which === "city" ? "__city" : "__studio";

const browser = await chromium.launch(launchOptions());
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, acceptDownloads: true });
await installTurnRelay(page);
page.on("pageerror", (e) => console.log("pageerror:", e.message));
await page.goto(`http://localhost:3000/${which === "city" ? "city" : ""}`, { waitUntil: "load" });
await page.waitForFunction((api) => window[api], api, { timeout: 60000 });
await page.waitForTimeout(6000);

const startFn = which === "city" ? "start" : "enter";
await page.evaluate(([api, fn, id]) => window[api][fn](id, { autopilot: true }), [api, startFn, id]);
console.log("phase:", await page.evaluate((api) => window[api].phase(), api));
await page.waitForTimeout(4000); // let the world settle before rolling
await page.evaluate((api) => window[api].startRecording(), api);
const t0 = Date.now();
for (const [i, t] of morphs.entries()) {
  await page.waitForTimeout(Math.max(0, t * 1000 - (Date.now() - t0)));
  await page.evaluate(([api, i]) => window[api].morph(i), [api, i]);
  console.log(`morph ${i} at ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
await page.waitForTimeout(Math.max(0, total * 1000 - (Date.now() - t0)));
const dataUrl = await page.evaluate(async (api) => {
  const url = await window[api].stopRecording();
  const blob = await (await fetch(url)).blob();
  return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
}, api);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.from(dataUrl.split(",")[1], "base64"));
console.log("saved", out);
await page.evaluate((api) => (window[api].leave || window[api].end)(), api);
await browser.close();
