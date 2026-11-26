// P72 box evidence page (tools/harness/boxes.html): the live confirm prompt with boxes on, on
// a fire clip and an attended-fire clip; draws the newest frame with its boxes and saves a PNG
// to docs/evidence/p72/ through the dev server. One billed call per clip.
import { getAI, GoogleAIBackend } from "firebase/ai";
import { app } from "../../../web/src/firebase/app";
import { createCloudVerifier, firebaseModelCall, loadCloudConfig } from "../../../web/src/inference/cloud";
import type { Box } from "../../../web/src/inference/cloud/boxes";
import { BUILTINS } from "../../../web/src/rules/builtins";
import type { Rule } from "../../../web/src/rules/model";
import { boxChecks, drawBoxes } from "./boxes";
import { validateManifest } from "./manifest";
import { extractFrames, repoUrl } from "./media";

const CLIPS: { id: string; ruleId: string }[] = [
  { id: "tree-fire-full", ruleId: "unattended-fire" },
  { id: "gen-fire-attended", ruleId: "fire-attended" },
];

type Result = { id: string; ruleId: string; ok: boolean; match?: boolean; boxes: Box[]; check?: ReturnType<typeof boxChecks>; saved?: string; error?: string };
declare global {
  interface Window {
    __boxes: { results: Result[]; done: boolean };
  }
}
window.__boxes = { results: [], done: false };

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });

async function frameCanvas(data: string): Promise<HTMLCanvasElement> {
  const img = new Image();
  img.src = `data:image/jpeg;base64,${data}`;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  c.getContext("2d")!.drawImage(img, 0, 0);
  return c;
}

async function save(name: string, c: HTMLCanvasElement): Promise<string> {
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), "image/png"));
  const r = await fetch(`/save-p72/${name}`, { method: "POST", body: blob });
  return r.ok ? await r.text() : `not saved (HTTP ${r.status})`;
}

async function main() {
  const config = await loadCloudConfig(app);
  $("config").textContent = `Remote Config: model ${config.modelName}, prompt v${config.promptVersion} (source: ${config.source}).`;
  const manifest = validateManifest(await (await fetch(repoUrl("tools/harness/clips/manifest.json"))).json(), BUILTINS.map((r) => r.id));
  const verifier = createCloudVerifier({ call: firebaseModelCall(ai), config });
  const run = $("run") as HTMLButtonElement;
  run.disabled = false;
  run.onclick = async () => {
    run.disabled = true;
    window.__boxes = { results: [], done: false };
    $("out").innerHTML = "";
    for (const { id, ruleId } of CLIPS) {
      $("status").textContent = `Running ${id}…`;
      const clip = manifest.clips.find((c) => c.id === id);
      const rule = BUILTINS.find((r) => r.id === ruleId) as Rule | undefined;
      if (!clip || !rule) {
        window.__boxes.results.push({ id, ruleId, ok: false, boxes: [], error: "clip or rule missing" });
        continue;
      }
      const frames = await extractFrames(clip.file, clip.frames);
      const r = await verifier.verifyVisual(
        { rule, frames, device: null, room: clip.room, sourceName: "Harness cam", unattended: clip.unattended ?? null },
        { boxes: true },
      );
      const div = document.createElement("div");
      div.className = "clip";
      $("out").appendChild(div);
      if (!r.ok) {
        window.__boxes.results.push({ id, ruleId, ok: false, boxes: [], error: `${r.reason}: ${r.message}` });
        div.innerHTML = `<h3>${esc(id)}</h3><p class="bad">${esc(r.reason)}: ${esc(r.message)}</p>`;
        continue;
      }
      const boxes = r.boxes ?? [];
      const check = boxChecks(r.match, boxes);
      const newest = [...frames].sort((a, b) => a.atMs - b.atMs).at(-1)!;
      const c = await frameCanvas(newest.data);
      drawBoxes(c.getContext("2d")!, c.width, c.height, boxes);
      const saved = await save(`${id}.png`, c);
      window.__boxes.results.push({ id, ruleId, ok: true, match: r.match, boxes, check, saved });
      const pass = check.ruleBoxed && check.allInFrame && check.degenerate === 0;
      div.innerHTML =
        `<h3>${esc(id)} · ${esc(ruleId)} · match=${r.match} (${r.confidence.toFixed(2)})</h3>` +
        `<p class="${pass ? "ok" : "bad"}">rule boxed: ${check.ruleBoxed} · all in frame: ${check.allInFrame} · degenerate: ${check.degenerate} · ${esc(saved)}</p>`;
      div.appendChild(c);
      const pre = document.createElement("pre");
      pre.textContent = JSON.stringify(boxes, null, 1);
      div.appendChild(pre);
    }
    $("status").textContent = "Done.";
    window.__boxes.done = true;
    run.disabled = false;
  };
}

main().catch((e) => ($("config").textContent = `Failed: ${e instanceof Error ? e.message : String(e)}`));
