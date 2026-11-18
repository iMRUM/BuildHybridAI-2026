// Harness for the cloud verifier (P06). Runs on web/'s dependencies so there is ONE
// Firebase SDK copy: the npm scripts in web/package.json link tools/harness/node_modules
// to web/node_modules (gitignored) before starting Vite or Vitest.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  // Clips are served from the repo root: /@fs paths would leak absolute paths, so the
  // page fetches them through the `clips` middleware below instead.
  server: { port: 5180, strictPort: true, fs: { allow: [repoRoot] } },
  resolve: { dedupe: ["firebase", "@firebase/app", "@firebase/ai"] },
  // VITE_APPCHECK_DEBUG_TOKEN comes from web/.env.local (gitignored), or from the
  // directory named by HARNESS_ENV_DIR (e.g. the main checkout's web/ when in a worktree).
  envDir: process.env.HARNESS_ENV_DIR || fileURLToPath(new URL("../../web", import.meta.url)),
  plugins: [
    {
      name: "repo-files",
      configureServer(server) {
        // GET /repo/<path> serves a file under the repo root (assets/ and tools/harness/clips/ only).
        server.middlewares.use("/repo", async (req, res, next) => {
          const { createReadStream, existsSync, statSync } = await import("node:fs");
          const { resolve, sep } = await import("node:path");
          const rel = decodeURIComponent((req.url ?? "/").split("?")[0]).replace(/^\/+/, "");
          const abs = resolve(repoRoot, rel);
          const allowed = [resolve(repoRoot, "assets") + sep, resolve(repoRoot, "tools/harness/clips") + sep];
          if (!allowed.some((a) => abs.startsWith(a)) || !existsSync(abs) || !statSync(abs).isFile()) return next();
          const types: Record<string, string> = {
            ".mp4": "video/mp4", ".webm": "video/webm", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
            ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".json": "application/json",
          };
          const ext = abs.slice(abs.lastIndexOf(".")).toLowerCase();
          res.setHeader("Content-Type", types[ext] ?? "application/octet-stream");
          res.setHeader("Content-Length", statSync(abs).size);
          createReadStream(abs).pipe(res);
        });
      },
    },
  ],
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
