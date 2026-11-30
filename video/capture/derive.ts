// Derives a take's marks from its text trace, its scripted actions and the hub's sound onsets (P19).
//   npx tsx capture/derive.ts take-02     → writes raw/take-02/marks.json and prints problems
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { validateMarks, type MarkName, type Marks } from "./marks";

export type TraceRow = { t: number; hub: string; main: string; backup: string };

/** cat-leaves.mp4: the cat jumps down 33.0 s in; the clip is 38 s and loops. */
export const CAT_LEAVES_AT = 33.2;
export const CAT_LOOP_SEC = 38;

const cloudCount = (hub: string): number => {
  const m = /(\d+) double-checks? in the cloud/.exec(hub);
  return m ? Number(m[1]) : -1;
};

export function deriveMarks(rows: TraceRow[], actions: Record<string, number>, onsets: number[]): Partial<Marks> {
  const m: Partial<Marks> = {};
  const first = (from: number, pred: (r: TraceRow) => boolean): number | undefined => rows.find((r) => r.t >= from && pred(r))?.t;
  const onsetIn = (from: number, to: number) => onsets.find((o) => o >= from && o <= to);
  const set = (k: MarkName, v: number | undefined) => {
    if (typeof v === "number") m[k] = v;
  };

  set("hubReady", actions.hubReady);
  const living = actions["source:Living room"] ?? 0;
  const onDevice = first(living, (r) => /Possible fire or smoke in the Living room/.test(r.hub));
  set("fireOnDevice", onDevice);
  set("fireTrigger", first(living, (r) => /Checking…/.test(r.hub)) ?? onDevice);
  if (onDevice !== undefined) {
    const before = cloudCount(rows.find((r) => r.t === onDevice)!.hub);
    const cloud = first(onDevice, (r) => cloudCount(r.hub) > before || /Fire detected in the Living room/.test(r.hub));
    set("fireCloud", cloud);
    if (cloud !== undefined) {
      set("mainAlert", first(cloud, (r) => /Unattended fire/.test(r.main)));
      set("siren", onsetIn(cloud, cloud + 15) ?? first(cloud, (r) => /Stop siren/.test(r.hub)));
      set("escalated", first(cloud, (r) => /Backup alert: Unattended fire/.test(r.backup) || /(reached|Sent to|told) Sam/i.test(r.main)));
    }
  }

  set("ruleTyped", actions.ruleTyped);
  set("ruleSaved", actions.ruleSaved);
  const catMatch = first(actions.ruleSaved ?? Infinity, (r) => /Cat on (the )?(kitchen )?counter( · \d+ s ago|\.)/i.test(r.hub));
  set("catMatch", catMatch);
  if (catMatch !== undefined) {
    const bark = onsetIn(catMatch, catMatch + 10);
    set("bark", bark);
    const kitchen = actions["source:Kitchen"];
    if (bark !== undefined && kitchen !== undefined) {
      let gone = kitchen + CAT_LEAVES_AT;
      while (gone < bark) gone += CAT_LOOP_SEC;
      set("catGone", gone);
    }
  }

  const hall = actions["source:Hallway"] ?? Infinity;
  const fallOnDevice = first(hall, (r) => /Person fallen in the Hallway/.test(r.hub));
  set("fallOnDevice", fallOnDevice);
  if (fallOnDevice !== undefined) {
    const before = cloudCount(rows.find((r) => r.t === fallOnDevice)!.hub);
    const fallCloud = first(fallOnDevice + 0.01, (r) => cloudCount(r.hub) > before);
    set("fallCloud", fallCloud);
    if (fallCloud !== undefined) set("checkinAsk", onsetIn(fallCloud, fallCloud + 20));
    set("backupFallAlert", first(fallOnDevice, (r) => /Backup alert: Person fallen|Nobody answered in time, so this came to you/.test(r.backup)));
    set("checkinNoAnswer", first(fallOnDevice, (r) => /Check-in: no answer/.test(r.backup) || /Check-in: no answer/.test(r.main)));
  }

  set("infoOpen", actions.infoOpen);
  set("takeEnd", actions.takeEnd);
  return m;
}

/** Start times (s) of sounds in the hub's audio: ends of silences longer than 0.4 s. */
export function audioOnsets(wav: string): number[] {
  const out = execSync(`ffmpeg -hide_banner -i "${wav}" -af silencedetect=noise=-45dB:d=0.4 -f null - 2>&1`, { maxBuffer: 64 << 20 }).toString();
  return [...out.matchAll(/silence_end: ([\d.]+)/g)].map((x) => Number(x[1]));
}

if (require.main === module) {
  const dir = join(__dirname, "..", "raw", process.argv[2] ?? "take-02");
  const rows = readFileSync(join(dir, "trace.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as TraceRow);
  const actions = JSON.parse(readFileSync(join(dir, "actions.json"), "utf8")) as Record<string, number>;
  const marks = deriveMarks(rows, actions, audioOnsets(join(dir, "audio.wav")));
  writeFileSync(join(dir, "marks.json"), JSON.stringify(marks, null, 2));
  console.log(marks);
  const problems = validateMarks(marks);
  console.log(problems.length ? `PROBLEMS: ${problems.join("; ")}` : "marks OK");
}
