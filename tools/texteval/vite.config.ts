// Text assistants eval (P48). Like tools/harness, it runs on web/'s dependencies so there is
// ONE Firebase SDK copy: the npm scripts in web/package.json link tools/texteval/node_modules
// to web/node_modules (gitignored) before starting Vite or Vitest.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  server: { port: 5181, strictPort: true, fs: { allow: [repoRoot] } },
  resolve: { dedupe: ["firebase", "@firebase/app", "@firebase/ai"] },
  // VITE_APPCHECK_DEBUG_TOKEN comes from web/.env.local or web/.env.quota.local (gitignored), or
  // from the directory named by TEXTEVAL_ENV_DIR / HARNESS_ENV_DIR (the main checkout's web/ in a worktree).
  envDir: process.env.TEXTEVAL_ENV_DIR || process.env.HARNESS_ENV_DIR || fileURLToPath(new URL("../../web", import.meta.url)),
  test: { include: ["src/**/*.test.ts"], environment: "jsdom" },
  plugins: [
    {
      name: "save-results",
      configureServer(server) {
        server.watcher.unwatch(fileURLToPath(new URL("./results", import.meta.url)));
        // POST /save?name=<file>.json writes the body to tools/texteval/results/<file>.json (dev only).
        server.middlewares.use("/save", async (req, res) => {
          const { mkdirSync, writeFileSync } = await import("node:fs");
          const name = new URL(req.url ?? "/", "http://x").searchParams.get("name") ?? "";
          if (req.method !== "POST" || !/^[\w.-]+\.json$/.test(name)) return void ((res.statusCode = 400), res.end("bad request"));
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const dir = fileURLToPath(new URL("./results", import.meta.url));
          mkdirSync(dir, { recursive: true });
          writeFileSync(`${dir}/${name}`, Buffer.concat(chunks));
          res.end("saved");
        });
      },
    },
  ],
});
