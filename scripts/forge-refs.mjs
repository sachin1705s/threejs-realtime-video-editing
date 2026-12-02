// Forge reference images for each style with SANA-Streaming (live, uses your Reactor key)
// and save them to public/styles/<id>.png so the app can start worlds instantly.
// Usage: node scripts/forge-refs.mjs [styleId ...]   (dev server must be running on :3000)
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, launchOptions } from "./pw.mjs";
import { installTurnRelay } from "./sandbox-net.mjs";

// --city forges the Courier city looks into public/city-styles instead.
const city = process.argv.includes("--city");
const ids = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const passes = Number((process.argv.find((a) => a.startsWith("--passes=")) || "--passes=3").split("=")[1]);
const settle = Number((process.argv.find((a) => a.startsWith("--settle=")) || "--settle=3").split("=")[1]);
const api = city ? "__city" : "__studio";
const dir = city ? "public/city-styles" : "public/styles";
const browser = await chromium.launch(launchOptions());
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await installTurnRelay(page);
page.on("pageerror", (e) => console.log("pageerror:", e.message));
page.on("console", (m) => /\[eden\]|error/i.test(m.text()) && console.log("console:", m.text().slice(0, 300)));
await page.goto(`http://localhost:3000/${city ? "city" : ""}`, { waitUntil: "load" });
await page.waitForFunction((api) => window[api], api, { timeout: 60000 });
await page.waitForTimeout(5000);
const all = city ? ["anime", "neon", "golden", "overgrown", "toytown"] : ["anime", "storybook", "neon", "frost", "ember"];
mkdirSync(dir, { recursive: true });
for (const id of ids.length ? ids : all) {
  const t0 = Date.now();
  console.log(`forging ${id}…`);
  await page.evaluate(([api, id, settle, passes]) => window[api].forgeOnly(id, settle, passes), [api, id, settle, passes]);
  const url = await page.evaluate(([api, id]) => window[api].referenceDataUrl(id), [api, id]);
  writeFileSync(`${dir}/${id}.png`, Buffer.from(url.split(",")[1], "base64"));
  console.log(`  saved ${dir}/${id}.png in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
await browser.close();
