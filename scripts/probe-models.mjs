// Connect to several Reactor models with the model-agnostic session and print what each one
// declares (input tracks, output tracks, commands). Usage: node scripts/probe-models.mjs model…
import { chromium, launchOptions } from "./pw.mjs";
import { installTurnRelay } from "./sandbox-net.mjs";
const models = process.argv.slice(2);
const browser = await chromium.launch(launchOptions());
const page = await browser.newPage();
await installTurnRelay(page);
await page.goto("http://localhost:3000/lab/probe", { waitUntil: "load" });
await page.waitForFunction(() => window.__probe, null, { timeout: 60000 });
const results = {};
for (const m of models) {
  const t0 = Date.now();
  try {
    const info = await page.evaluate((m) => window.__probe(m), m);
    results[m] = info;
    console.log(`\n${m}  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    console.log("  inputs :", info.inputs.map((t) => `${t.name}:${t.kind}`).join(", ") || "—");
    console.log("  outputs:", info.outputs.map((t) => `${t.name}:${t.kind}`).join(", ") || "—");
    console.log("  commands:", info.commands.map((c) => `${c.name}(${c.params.map((p) => p.name + (p.required ? "" : "?")).join(",")})`).join(" "));
  } catch (e) {
    console.log(`\n${m}: ERROR ${e.message.split("\n")[0]}`);
    results[m] = { error: e.message.split("\n")[0] };
  }
}
(await import("node:fs")).writeFileSync("scripts/probe-results.json", JSON.stringify(results, null, 2));
await browser.close();
