// Resolve Playwright from the project, or fall back to a globally installed copy.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
const require = createRequire(import.meta.url);
let pw;
try {
  pw = require("playwright");
} catch {
  const root = execSync("npm root -g").toString().trim();
  pw = require(`${root}/playwright`);
}
export const { chromium } = pw;
export const LAUNCH_ARGS = [
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--autoplay-policy=no-user-gesture-required",
];

// In sandboxes that route HTTPS through a proxy, hand it to the browser too (localhost bypasses it).
export function launchOptions() {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  return {
    args: LAUNCH_ARGS,
    ...(proxy ? { proxy: { server: proxy, bypass: "localhost,127.0.0.1" } } : {}),
  };
}
