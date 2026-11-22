// Voice eval page (P49). Runs on web/'s dependencies so there is ONE Firebase SDK copy:
// the npm scripts in web/package.json link tools/voiceeval/node_modules to web/node_modules.
// Spec: docs/superpowers/specs/2026-11-21-p49-voice-eval-design.md
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { repoPath } from "./src/repoPath";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

const TYPES: Record<string, string> = {
  ".webm": "audio/webm", ".wav": "audio/wav", ".json": "application/json", ".md": "text/markdown",
};

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  server: { port: 5182, strictPort: true, fs: { allow: [repoRoot] } },
  resolve: { dedupe: ["firebase", "@firebase/app", "@firebase/ai"] },
  // VITE_APPCHECK_DEBUG_TOKEN comes from web/.env.quota.local (gitignored), or from the directory
  // named by HARNESS_ENV_DIR (e.g. the main checkout's web/ when in a worktree).
  envDir: process.env.HARNESS_ENV_DIR || fileURLToPath(new URL("../../web", import.meta.url)),
  plugins: [
    {
      name: "voiceeval-files",
      configureServer(server) {
        // GET /repo/<rel> reads, POST /save/<rel> writes: only under tools/voiceeval/{cases,results}/.
        server.middlewares.use(async (req, res, next) => {
          const url = req.url ?? "";
          const m = /^\/(repo|save)\/(.*)$/.exec(url.split("?")[0]);
          if (!m) return next();
          const { createReadStream, existsSync, statSync, mkdirSync, writeFileSync } = await import("node:fs");
          const { dirname, extname } = await import("node:path");
          const abs = repoPath(repoRoot, decodeURIComponent(m[2]));
          if (!abs) {
            res.statusCode = 403;
            return res.end("path not allowed");
          }
          if (m[1] === "repo") {
            if (req.method !== "GET" || !existsSync(abs) || !statSync(abs).isFile()) {
              res.statusCode = 404;
              return res.end();
            }
            res.setHeader("Content-Type", TYPES[extname(abs).toLowerCase()] ?? "application/octet-stream");
            res.setHeader("Cache-Control", "no-store");
            return createReadStream(abs).pipe(res);
          }
          if (req.method !== "POST") {
            res.statusCode = 405;
            return res.end();
          }
          const chunks: Buffer[] = [];
          req.on("data", (c: Buffer) => chunks.push(c));
          req.on("end", () => {
            mkdirSync(dirname(abs), { recursive: true });
            writeFileSync(abs, Buffer.concat(chunks));
            res.statusCode = 200;
            res.end("saved");
          });
        });
      },
    },
  ],
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
