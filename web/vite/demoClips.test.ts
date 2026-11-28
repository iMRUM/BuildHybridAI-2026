// @vitest-environment node
import { describe, expect, it } from "vitest";
import { demoClips } from "./demoClips";

type Emitted = { type: string; fileName: string; source: Uint8Array };

describe("demoClips plugin", () => {
  it("emits the four bundled clips under demo/", () => {
    const emitted: Emitted[] = [];
    const plugin = demoClips();
    const hook = plugin.generateBundle as unknown as (this: { emitFile(f: Emitted): string }) => void;
    hook.call({ emitFile: (f) => (emitted.push(f), f.fileName) });
    expect(emitted.map((e) => e.fileName).sort()).toEqual(
      ["demo/baby-crying.mp3", "demo/cat-counter-hold.mp4", "demo/fall-hold.mp4", "demo/fire-unattended.mp4"],
    );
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
    let passed = false;
    mw!({ url: "/demo/../package.json", headers: {} }, new FakeRes(), () => (passed = true));
    expect(passed).toBe(true);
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
