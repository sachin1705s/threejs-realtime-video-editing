// Screenshot the studio (no live calls) — usage: node scripts/shot.mjs out.png [autopilotSeconds]
import { chromium } from "./pw.mjs";
const [out = "shot.png", secs = "0"] = process.argv.slice(2);
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on("console", (m) => m.type() === "error" && console.log("console:", m.text()));
page.on("pageerror", (e) => console.log("pageerror:", e.message));
await page.goto(process.env.URL || "http://localhost:3000/", { waitUntil: "load" });
await page.waitForTimeout(4000);
if (Number(secs) > 0) {
  await page.evaluate(() => { const s = window.__studio; s.setAutopilot(true); });
  await page.evaluate(() => import("/_next/static/chunks/").catch(() => {})).catch(() => {});
  await page.evaluate(() => window.__unfreeze && window.__unfreeze());
  await page.waitForTimeout(Number(secs) * 1000);
}
await page.screenshot({ path: out });
await browser.close();
