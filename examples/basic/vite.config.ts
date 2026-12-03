import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import { mintToken } from "../../src/server";

const root = fileURLToPath(new URL("../..", import.meta.url));
const MODELS = ["reactor/eden-live", "reactor/sana-streaming", "reactor/vidu-s2-editing", "xmax/x2"];

export default defineConfig(({ mode }) => {
  const apiKey = loadEnv(mode, root, "REACTOR_").REACTOR_API_KEY;
  return {
    resolve: { alias: { "threejs-realtime-video-editing": `${root}src/index.ts` } },
    plugins: [
      {
        // The token route. In a real app this lives on your server.
        name: "reactor-token",
        configureServer(server) {
          server.middlewares.use("/api/token", async (_req, res) => {
            res.setHeader("Content-Type", "application/json");
            try {
              if (!apiKey) throw new Error("REACTOR_API_KEY is not set. Copy .env.example to .env.local and add your key.");
              res.end(JSON.stringify(await mintToken({ apiKey, models: MODELS })));
            } catch (e) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }));
            }
          });
        },
      },
    ],
  };
});
