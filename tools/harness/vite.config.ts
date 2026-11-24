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
        // POST /save/<name>.json writes a run export to docs/evidence/runs/ (P46): dev server only,
        // localhost only, no other directory.
        server.middlewares.use("/save", async (req, res, next) => {
          if (req.method !== "POST") return next();
          const { mkdirSync, writeFileSync } = await import("node:fs");
          const { resolve } = await import("node:path");
          const { parseRunName } = await import("./src/saveName");
          const name = parseRunName(req.url);
          if (!name) {
            res.statusCode = 400;
            return res.end("bad name");
          }
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const body = Buffer.concat(chunks).toString("utf8");
          try {
            JSON.parse(body);
          } catch {
            res.statusCode = 400;
            return res.end("not JSON");
          }
          const dir = resolve(repoRoot, "docs/evidence/runs");
          mkdirSync(dir, { recursive: true });
          writeFileSync(resolve(dir, name), body);
          res.end(`saved docs/evidence/runs/${name}`);
        });
        // POST /save-p72/<name>.png writes a box evidence PNG to docs/evidence/p72/ (P72): dev server only.
        server.middlewares.use("/save-p72", async (req, res, next) => {
          if (req.method !== "POST") return next();
          const { mkdirSync, writeFileSync } = await import("node:fs");
          const { resolve } = await import("node:path");
          const { MAX_PNG_BYTES, parsePngName, readBody } = await import("./src/savePng");
          const name = parsePngName(req.url);
          if (!name) {
            res.statusCode = 400;
            return res.end("bad name");
          }
          const body = await readBody(req as AsyncIterable<Buffer>, MAX_PNG_BYTES);
          if (!body) {
            res.statusCode = 413;
            return res.end("too large");
          }
          if (body.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
            res.statusCode = 400;
            return res.end("not PNG");
          }
          const dir = resolve(repoRoot, "docs/evidence/p72");
          mkdirSync(dir, { recursive: true });
          writeFileSync(resolve(dir, name), body);
          res.end(`saved docs/evidence/p72/${name}`);
        });
        // GET /repo/<path> serves a file under the repo root (assets/, tools/harness/clips/ and P70's
        // tools/harness/liveclips/ only).
        server.middlewares.use("/repo", async (req, res, next) => {
          const { createReadStream, existsSync, statSync } = await import("node:fs");
          const { resolve, sep } = await import("node:path");
          const { repoPath } = await import("./src/repoPath");
          const rel = repoPath(req.url);
          if (rel === null) return next();
          const abs = resolve(repoRoot, rel);
          const allowed = ["assets", "tools/harness/clips", "tools/harness/liveclips"].map((d) => resolve(repoRoot, d) + sep);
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
