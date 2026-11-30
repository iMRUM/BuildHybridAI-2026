/// <reference types="node" />
// P14: serves the bundled demo clips (assets/demo/) at /demo/ in dev and emits them into
// dist/demo/ at build, so the hosted app plays them without keeping a second copy in git.
import { createReadStream, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pipeline } from "node:stream";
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

/**
 * P82: one `bytes=` range of a `size`-byte file (Safari asks for ranges before it plays a video).
 * null: no header, or one we answer with the whole file (another unit, several ranges, garbage).
 */
export function parseRange(header: string | undefined, size: number): { start: number; end: number } | "unsatisfiable" | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? "");
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let start: number;
  let end: number;
  if (m[1] === "") {
    const n = Number(m[2]); // the last n bytes
    if (n === 0) return "unsatisfiable";
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  return start >= size || start > end ? "unsatisfiable" : { start, end };
}

export function demoClips(dir = resolve(here, "../../assets/demo"), p53Dir = resolve(here, "../../assets/generated/P53")): Plugin {
  return {
    name: "hearthguard-demo-clips",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?")[0];
        const name = path.startsWith("/demo/") ? decodeURIComponent(path.slice("/demo/".length)) : "";
        if (!DEMO_CLIPS.includes(name)) return next();
        // P104: stat, then stream only the bytes asked for; HEAD gets the headers alone.
        const file = fileOf(name, dir, p53Dir);
        const { size, mtime, mtimeMs } = statSync(file);
        const etag = `W/"${size.toString(36)}-${Math.floor(mtimeMs).toString(36)}"`;
        const lastModified = mtime.toUTCString();
        const common = {
          "Content-Type": typeOf(name),
          "Accept-Ranges": "bytes",
          "Cache-Control": "no-cache",
          ETag: etag,
          "Last-Modified": lastModified,
        };
        // If-Range naming another version of the file: answer with the whole file, not a range.
        const ifRange = req.headers["if-range"];
        const rangeHeader = ifRange === undefined || ifRange === etag || ifRange === lastModified ? req.headers.range : undefined;
        const range = parseRange(rangeHeader, size);
        if (range === "unsatisfiable") {
          res.writeHead(416, { ...common, "Content-Range": `bytes */${size}` });
          return res.end();
        }
        const start = range ? range.start : 0;
        const end = range ? range.end : size - 1;
        res.writeHead(range ? 206 : 200, {
          ...common,
          "Content-Length": end - start + 1,
          ...(range && { "Content-Range": `bytes ${start}-${end}/${size}` }),
        });
        if (req.method === "HEAD" || size === 0) return res.end();
        // pipeline, not pipe: a dropped request (browsers abort video requests all the time) closes the file.
        pipeline(createReadStream(file, { start, end }), res, (e) => e && res.destroy());
      });
    },
    generateBundle() {
      for (const name of DEMO_CLIPS) {
        this.emitFile({ type: "asset", fileName: `demo/${name}`, source: readFileSync(fileOf(name, dir, p53Dir)) });
      }
    },
  };
}
