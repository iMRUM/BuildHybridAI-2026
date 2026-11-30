// @vitest-environment node
import { describe, expect, it } from "vitest";
import { statSync } from "node:fs";
import { resolve } from "node:path";
import { demoClips, parseRange } from "./demoClips";
import { DEMO_CLIPS } from "../src/demo/catalog";

type Emitted = { type: string; fileName: string; source: Uint8Array };

describe("demoClips plugin", () => {
  it("emits every bundled clip under demo/, the curated P53 ones under demo/p53/ (P87)", () => {
    const emitted: Emitted[] = [];
    const plugin = demoClips();
    const hook = plugin.generateBundle as unknown as (this: { emitFile(f: Emitted): string }) => void;
    hook.call({ emitFile: (f) => (emitted.push(f), f.fileName) });
    const names = emitted.map((e) => e.fileName);
    expect(names).toEqual(DEMO_CLIPS.map((c) => `demo/${c}`));
    for (const n of ["demo/baby-crying.mp3", "demo/cat-counter-hold.mp4", "demo/fall-hold.mp4", "demo/fire-unattended.mp4", "demo/fire-attended.mp4", "demo/smoke-alarm.mp3"])
      expect(names).toContain(n);
    expect(names.some((n) => n.startsWith("demo/p53/gen-p53-dangerous-waves-"))).toBe(true);
    for (const e of emitted) {
      expect(e.type).toBe("asset");
      expect(e.source.byteLength).toBeGreaterThan(10_000);
    }
  });

  it("answers dev requests for a clip with its media type, and passes everything else on", async () => {
    const plugin = demoClips();
    let mw: ((req: { url?: string; headers: Record<string, string> }, res: FakeRes, next: () => void) => void) | undefined;
    const configure = plugin.configureServer as unknown as (s: { middlewares: { use(f: typeof mw): void } }) => void;
    configure({ middlewares: { use: (f) => (mw = f) } });
    const res = new FakeRes();
    await new Promise<void>((done) => {
      res.onEnd = done;
      mw!({ url: "/demo/fall-hold.mp4", headers: {} }, res, () => done());
    });
    expect(res.headers["Content-Type"]).toBe("video/mp4");
    expect(res.body).toBeGreaterThan(10_000);
    const p53 = new FakeRes();
    await new Promise<void>((done) => {
      p53.onEnd = done;
      mw!({ url: `/demo/${DEMO_CLIPS.find((c) => c.startsWith("p53/") && c.endsWith(".mp4"))}`, headers: {} }, p53, () => done());
    });
    expect(p53.headers["Content-Type"]).toBe("video/mp4");
    expect(p53.body).toBeGreaterThan(10_000);
    let passed = false;
    mw!({ url: "/demo/../package.json", headers: {} }, new FakeRes(), () => (passed = true));
    expect(passed).toBe(true);
  });
});

describe("parseRange (P82)", () => {
  it.each([
    [undefined, null],
    ["bytes=0-9", { start: 0, end: 9 }],
    ["bytes=90-", { start: 90, end: 99 }],
    ["bytes=-10", { start: 90, end: 99 }],
    ["bytes=50-500", { start: 50, end: 99 }],
    ["bytes=100-", "unsatisfiable"],
    ["bytes=5-2", "unsatisfiable"],
    ["bytes=-0", "unsatisfiable"],
    ["items=0-1", null],
    ["bytes=0-1,5-6", null],
    ["bytes=abc", null],
  ] as const)("%s of 100 bytes -> %j", (header, want) => {
    expect(parseRange(header, 100)).toEqual(want);
  });
});

describe("dev clip server Range requests (P82, Safari)", () => {
  const size = statSync(resolve(__dirname, "../../assets/demo/fall-hold.mp4")).size;
  function serve(range?: string): Promise<FakeRes> {
    const plugin = demoClips();
    let mw: ((req: { url?: string; headers: Record<string, string> }, res: FakeRes, next: () => void) => void) | undefined;
    const configure = plugin.configureServer as unknown as (s: { middlewares: { use(f: typeof mw): void } }) => void;
    configure({ middlewares: { use: (f) => (mw = f) } });
    const res = new FakeRes();
    return new Promise((done) => {
      res.onEnd = () => done(res);
      mw!({ url: "/demo/fall-hold.mp4", headers: range ? { range } : {} }, res, () => done(res));
    });
  }

  it("answers a byte range with 206 and that slice", async () => {
    const res = await serve("bytes=0-99");
    expect(res.statusCode).toBe(206);
    expect(res.headers["Content-Range"]).toBe(`bytes 0-99/${size}`);
    expect(res.headers["Content-Length"]).toBe(100);
    expect(res.headers["Accept-Ranges"]).toBe("bytes");
    expect(res.body).toBe(100);
  });

  it("clamps a range past the end to the last byte", async () => {
    const res = await serve(`bytes=${size - 10}-${size + 1000}`);
    expect(res.statusCode).toBe(206);
    expect(res.headers["Content-Range"]).toBe(`bytes ${size - 10}-${size - 1}/${size}`);
    expect(res.body).toBe(10);
  });

  it("says it accepts ranges on a whole-file answer", async () => {
    const res = await serve();
    expect(res.statusCode).toBe(200);
    expect(res.headers["Accept-Ranges"]).toBe("bytes");
    expect(res.body).toBe(size);
  });

  it("answers an unsatisfiable range with 416 and the size", async () => {
    const res = await serve("bytes=999999999-");
    expect(res.statusCode).toBe(416);
    expect(res.headers["Content-Range"]).toBe(`bytes */${size}`);
    expect(res.body).toBe(0);
  });
});

class FakeRes {
  statusCode = 200;
  headers: Record<string, string | number> = {};
  body = 0;
  onEnd: () => void = () => {};
  setHeader(k: string, v: string | number) {
    this.headers[k] = v;
  }
  writeHead(code: number, h?: Record<string, string | number>) {
    this.statusCode = code;
    Object.assign(this.headers, h ?? {});
    return this;
  }
  write(c: Uint8Array) {
    this.body += c.byteLength;
    return true;
  }
  end(c?: Uint8Array) {
    if (c) this.body += c.byteLength;
    this.onEnd();
  }
  on() {
    return this;
  }
  once() {
    return this;
  }
  emit() {
    return true;
  }
}
