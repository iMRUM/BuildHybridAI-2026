/// <reference types="node" />
// P14: serves the bundled demo clips (assets/demo/) at /demo/ in dev and emits them into
// dist/demo/ at build, so the hosted app plays them without keeping a second copy in git.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { DEMO_CLIPS } from "../src/demo/catalog.ts";

const here = dirname(fileURLToPath(import.meta.url));
const TYPES: Record<string, string> = { mp4: "video/mp4", mp3: "audio/mpeg" };
const typeOf = (name: string) => TYPES[name.slice(name.lastIndexOf(".") + 1)] ?? "application/octet-stream";

/** "p53/<file>" is a curated P53 eval clip (P87); any other name is under assets/demo/. */
function fileOf(name: string, dir: string, p53Dir: string): string {
  return name.startsWith("p53/") ? resolve(p53Dir, name.slice(4)) : resolve(dir, name);
}

export function demoClips(dir = resolve(here, "../../assets/demo"), p53Dir = resolve(here, "../../assets/generated/P53")): Plugin {
  return {
    name: "hearthguard-demo-clips",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?")[0];
        const name = path.startsWith("/demo/") ? decodeURIComponent(path.slice("/demo/".length)) : "";
        if (!DEMO_CLIPS.includes(name)) return next();
        const body = readFileSync(fileOf(name, dir, p53Dir));
        res.writeHead(200, { "Content-Type": typeOf(name), "Content-Length": body.byteLength, "Cache-Control": "no-cache" });
        res.end(body);
      });
    },
    generateBundle() {
      for (const name of DEMO_CLIPS) {
        this.emitFile({ type: "asset", fileName: `demo/${name}`, source: readFileSync(fileOf(name, dir, p53Dir)) });
      }
    },
  };
}
