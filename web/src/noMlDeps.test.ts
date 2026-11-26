// @vitest-environment node
// P72 / spec §3: no ML outside Firebase AI Logic. Boxes come from Gemini, never a local detector.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ML = /yolo|ultralytics|tensorflow|tfjs|onnx|mediapipe|opencv|ml5|coco-ssd/i;

export function mlDeps(pkg: Record<string, unknown>): string[] {
  const keys = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]
    .flatMap((k) => Object.keys((pkg[k] as Record<string, string> | undefined) ?? {}));
  return keys.filter((name) => ML.test(name));
}

describe("no ML dependency (P72)", () => {
  it("web/package.json has no detector library", () => {
    const pkg = JSON.parse(readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8"));
    expect(mlDeps(pkg)).toEqual([]);
  });

  it("the guard catches one", () => {
    expect(mlDeps({ dependencies: { "@tensorflow/tfjs": "1" }, devDependencies: { "onnxruntime-web": "1", react: "19" } })).toEqual([
      "@tensorflow/tfjs",
      "onnxruntime-web",
    ]);
  });
});
