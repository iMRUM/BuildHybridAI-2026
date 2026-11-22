// Prompts for the text assistants (P36). Event text only; single-turn (Nano).
import type { CompactLog } from "./compact";

export const MAX_QUESTION_CHARS = 300;

const ROLE =
  "You are Hearthguard, a home-safety monitor. You only know the event log below. " +
  "Each line is one event, or a group of repeats (×N), newest first. The counts at the top are exact: use them, do not recount.";

function when(at: number, timeZone?: string): string {
  const d = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  }).format(at);
  const t = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).format(at);
  return `${d}, ${t}`;
}

const logBlock = (log: CompactLog) => `<log>\n${log.text}\n</log>`;

export function digestPrompt(log: CompactLog, window: { from: number; now: number; timeZone?: string }): string {
  return [
    ROLE,
    `It is now ${when(window.now, window.timeZone)}. The log covers events since ${when(window.from, window.timeZone)}, while the owner was away.`,
    logBlock(log),
    "Write a 2-4 sentence summary for the owner, most serious first: what happened, where, and whether it was handled (acknowledged, escalated, or still open). " +
      "Mention every type of real event at least briefly, and false alarms avoided if there were any. If nothing happened, say so in one sentence. Do not greet or sign off. Plain text, no lists, no markdown.",
  ].join("\n\n");
}

export function askPrompt(log: CompactLog, question: string, now: number, timeZone?: string): string {
  const q = question.trim().slice(0, MAX_QUESTION_CHARS);
  return [
    ROLE,
    `It is now ${when(now, timeZone)}. The log covers the last 24 hours.`,
    logBlock(log),
    `<question>${q}</question>`,
    "Answer the question in 1-3 plain sentences, using only the log. " +
      "The log lists everything detected: if the question asks whether anything happened (in a room, or at all) and the log has no such events, answer that nothing was detected. " +
      "If it asks about something the log never mentions and no rule watches for (a pet, a lock, the temperature), the log does not answer it: start your reply with \"I don't know\" and say the log covers the last 24 hours. " +
      "Only when you don't know, mention what the log covers. Do not greet or sign off. No markdown.",
  ].join("\n\n");
}
