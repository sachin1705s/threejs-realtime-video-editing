// End-to-end test of reactor-three: drive the Model Lab against several Reactor models with the
// same generic code path, and check each one streams video. Writes screenshots + a JSON report.
// Usage: node scripts/test-lab.mjs [model…]   (dev server on :3000)
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, launchOptions } from "./pw.mjs";
import { installTurnRelay } from "./sandbox-net.mjs";

const models = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["reactor/eden-live", "reactor/sana-streaming", "reactor/lingbot-world-2", "reactor/helios"];
mkdirSync("test-results", { recursive: true });
const browser = await chromium.launch(launchOptions());
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await installTurnRelay(page);
page.on("pageerror", (e) => console.log("pageerror:", e.message));
await page.goto("http://localhost:3000/lab", { waitUntil: "load" });
await page.waitForFunction(() => window.__lab, null, { timeout: 60000 });
await page.waitForTimeout(5000);

// Is a <video> on the page (flat output) or the screen texture actually receiving frames?
const frames = () =>
  page.evaluate(async () => {
    const vids = [...document.querySelectorAll("video")].filter((v) => v.srcObject);
    const all = [...document.querySelectorAll("video")];
    const v = vids[0];
    if (!v) return { videos: all.length, decoded: 0 };
    const q = v.getVideoPlaybackQuality?.();
    return { videos: all.length, w: v.videoWidth, h: v.videoHeight, decoded: q?.totalVideoFrames ?? 0 };
  });

const report = [];
for (const m of models) {
  const slug = m.split("/")[1];
  const r = { model: m, ok: false };
  const t0 = Date.now();
  try {
    await page.evaluate((m) => window.__lab.connect(m), m);
    r.connectSec = +((Date.now() - t0) / 1000).toFixed(1);
    const info = await page.evaluate(() => window.__lab.info());
    r.inputs = info.inputs.map((t) => t.name);
    r.outputs = info.outputs.map((t) => t.name);
    r.commands = info.commands.length;
    const t1 = Date.now();
    await page.evaluate(() => window.__lab.start());
    r.phase = await page.evaluate(() => window.__lab.phase());
    if (r.phase === "error") r.message = await page.locator(".status").innerText();
    r.startSec = +((Date.now() - t1) / 1000).toFixed(1);
    await page.waitForTimeout(6000);
    if (m === "reactor/lingbot-world-2") {
      // Scene ↔ Model: hold W to drive forward inside the model's world.
      await page.keyboard.down("w");
      await page.waitForTimeout(4000);
      await page.keyboard.up("w");
      r.drove = true;
    }
    await page.waitForTimeout(4000);
    const f1 = await frames();
    await page.waitForTimeout(6000);
    const f2 = await frames();
    r.video = { ...f2, framesIn6s: f2.decoded - f1.decoded };
    await page.screenshot({ path: `test-results/lab-${slug}.png` });
    r.ok = r.phase === "live" && r.video.framesIn6s > 0;
    if (!r.ok) r.debug = await page.evaluate(() => window.__lab.debug());
  } catch (e) {
    r.error = e.message.split("\n")[0];
  }
  await page.evaluate(() => window.__lab.disconnect()).catch(() => {});
  console.log(JSON.stringify(r));
  report.push(r);
}
writeFileSync("test-results/lab-report.json", JSON.stringify(report, null, 2));
console.log(`\n${report.filter((r) => r.ok).length}/${report.length} models passed`);
await browser.close();
