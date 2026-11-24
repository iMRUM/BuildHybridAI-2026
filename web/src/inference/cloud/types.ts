// Cloud verifier types (P06). Spec:
// docs/superpowers/specs/2026-11-18-p06-cloud-verifier-and-audio-rules-design.md
import type { DeviceVerdict, Rule } from "../../rules/model";
import type { Box } from "./boxes";

/** One camera frame, base64 without the data: prefix. `atMs` orders frames in time. */
export type Frame = { mimeType: "image/jpeg" | "image/png"; data: string; atMs: number };

/** A short audio clip, base64. `mimeType` is the recorder's type, e.g. "audio/webm". */
export type AudioClip = { mimeType: string; data: string; durationMs: number };

export type VisualInput = {
  rule: Rule;
  frames: Frame[];
  device: DeviceVerdict | null;
  room: string;
  sourceName: string;
  unattended: boolean | null;
};

export type AudioInput = { rules: Rule[]; clip: AudioClip; room: string; sourceName: string };

export type Usage = { inputTokens: number; outputTokens: number };

export type CloudFailReason = "unavailable" | "quota" | "timeout" | "invalid_response";

type ResultMeta = { ruleId: string; latencyMs: number; model: string; promptVersion: number; usage: Usage | null };

export type CloudResult =
  | (ResultMeta & { ok: true; match: boolean; confidence: number; alertText: string; note: string; boxes?: Box[] })
  | (ResultMeta & { ok: false; reason: CloudFailReason; message: string });

/** `boxes` only when the call asked for them (P72). */
export type ParsedVerdict = { ruleId: string; match: boolean; confidence: number; alertText: string; note: string; boxes?: Box[] };
