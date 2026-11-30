// "While you were away" digest and Ask-your-home (P36). Event text only, PREFER_ON_DEVICE;
// each answer is labelled with where the SDK ran it.
import { nanoProps } from "../nano";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { answerAsk, answerDigest, compactLog, MAX_QUESTION_CHARS, type TextAnswer, type TextAssistant } from "../../../inference/text";
import type { EventDoc } from "../../../rules/model";
import { ms } from "../format";
import { DAY_MS, DIGEST_EVENT_LIMIT, firestoreListEvents, useWindowEvents, type ListEvents } from "./window";

export const PRIVACY_NOTE = "Reads event text only, never camera frames.";
const PRIVACY_TITLE = "Without on-device AI, or if its answer can't be read, the text is sent to Gemini in the cloud.";

/**
 * P78 (decision 6a): each bubble says where Gemini ran, in the meaning colours. A digest written from
 * the log alone (no model) carries no chip.
 */
const CHIP: Record<"digest" | "ask", Partial<Record<TextAnswer["source"], string>>> = {
  digest: { device: "Written on this laptop", cloud: "Written in the cloud" },
  ask: { device: "Answered on this laptop", cloud: "Answered in the cloud" },
};
const MODEL: Partial<Record<TextAnswer["source"], string>> = { device: "Gemini Nano", cloud: "Gemini" };

type Run = { status: "idle" } | { status: "busy" } | { status: "done"; answer: TextAnswer } | { status: "error"; message: string };

type Job = () => Promise<TextAnswer>;

/**
 * Runs one job at a time; `retry` re-runs the last one. Results of superseded runs are
 * dropped. A job may fetch first (Ask re-fetches events); any failure shows as an error with
 * Retry, like a failed model call.
 */
function useRun() {
  const [state, setState] = useState<Run>({ status: "idle" });
  const last = useRef<Job | null>(null);
  const seq = useRef(0);
  const run = useCallback(
    (job: Job) => {
      last.current = job;
      const id = ++seq.current;
      setState({ status: "busy" });
      Promise.resolve()
        .then(job)
        .then(
          (answer) => id === seq.current && setState({ status: "done", answer }),
          (e: unknown) => id === seq.current && setState({ status: "error", message: e instanceof Error ? e.message : String(e) }),
        );
    },
    [],
  );
  const retry = useCallback(() => last.current !== null && run(last.current), [run]);
  const set = useCallback((s: Run) => {
    seq.current++;
    setState(s);
  }, []);
  return { state, run, retry, set };
}

/** The digest's sentences say "while you were out"; on a first visit there was no "out" to speak of. */
const lastDay = (text: string) => text.replace(/ while you were (out|away)/g, " in the last 24 hours");

function Answer({ run, retry, kind, firstVisit = false }: { run: Run; retry: () => void; kind: "digest" | "ask"; firstVisit?: boolean }) {
  if (run.status === "busy") return <p role="status" className="muted">Thinking…</p>;
  if (run.status === "error")
    return (
      <p role="alert" className="digest-error">
        Couldn't get an answer: {run.message} <button className="link" onClick={retry}>Retry</button>
      </p>
    );
  if (run.status !== "done") return null;
  const { answer } = run;
  const chip = CHIP[kind][answer.source];
  const model = MODEL[answer.source];
  return (
    <div className="bubble bubble-answer">
      <p>{firstVisit && kind === "digest" ? lastDay(answer.text) : answer.text}</p>
      {chip && (
        <p className="bubble-meta">
          <span className={`badge where-badge where-${answer.source}`}>{chip}</span>
          {model && (
            <span className="muted" {...nanoProps(model)}>
              {model}
            </span>
          )}
          <span className="muted">{ms(answer.latencyMs)}</span>
        </p>
      )}
    </div>
  );
}

const atOf = (e: EventDoc, now: number) => (e.createdAt ? e.createdAt.toMillis() : now);

function sinceText(since: number, now: number): string {
  const sameDay = new Date(since).toDateString() === new Date(now).toDateString();
  const t = new Date(since).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return sameDay ? t : `${new Date(since).toLocaleDateString([], { weekday: "short" })} ${t}`;
}

export function DigestCard({
  hid,
  since,
  assistant,
  list = firestoreListEvents,
  now = Date.now,
  live,
  firstVisit = false,
}: {
  hid: string;
  since: number;
  assistant: TextAssistant;
  list?: ListEvents;
  now?: () => number;
  /**
   * The hub's live events (critique 2026-11-28): ones that arrived after the summary was fetched
   * count too, so the card never says "nothing happened" beside a fire on the Events list.
   */
  live?: EventDoc[];
  /** No earlier visit on this browser: there was no "while you were out", only the last 24 h. */
  firstVisit?: boolean;
}) {
  // A ref, so an inline `now` prop never re-runs the digest.
  const nowRef = useRef(now);
  nowRef.current = now;
  const [refreshKey, setRefreshKey] = useState(0);
  // One query serves both: Ask covers the last 24 h, the digest the part since last seen.
  const [askFrom, setAskFrom] = useState(() => now() - DAY_MS);
  const events = useWindowEvents(hid, askFrom, refreshKey, list);
  const digest = useRun();
  const ask = useRun();
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState<string | null>(null);

  const digestEvents = useMemo(() => {
    if (events.status !== "ready") return null;
    const t = nowRef.current();
    return events.events.filter((e) => atOf(e, t) >= since);
  }, [events, since]);

  const { run: runDigest, set: setDigest } = digest;
  useEffect(() => {
    if (!digestEvents) return;
    const t = nowRef.current();
    const log = compactLog(digestEvents, { now: t });
    if (log.total === 0) setDigest({ status: "idle" });
    else runDigest(() => answerDigest(assistant, log, { from: since, now: t }));
  }, [digestEvents, since, runDigest, setDigest, assistant]);

  const refresh = useCallback(() => {
    setAskFrom(nowRef.current() - DAY_MS);
    setRefreshKey((k) => k + 1);
  }, []);

  // A new window start (the tab was shown again): reload the events and redo the digest.
  const firstSince = useRef(since);
  useEffect(() => {
    if (since !== firstSince.current) {
      firstSince.current = since;
      refresh();
    }
  }, [since, refresh]);

  // Ask always reads the events of the last 24 h fresh, so it sees what happened since load.
  const onAsk = (e: React.FormEvent) => {
    e.preventDefault();
    if (events.status !== "ready" || !question.trim()) return;
    const q = question;
    setAsked(q.trim());
    ask.run(async () => {
      const t = nowRef.current();
      const fresh = await list(hid, t - DAY_MS, DIGEST_EVENT_LIMIT);
      return answerAsk(assistant, compactLog(fresh, { now: t }), q, { now: t });
    });
  };

  // Live events since the window start that the fetched summary doesn't know about yet.
  const fresh = useMemo(() => {
    if (!digestEvents || !live) return 0;
    const known = new Set(digestEvents.map((e) => e.id));
    const t = nowRef.current();
    return live.filter((e) => !known.has(e.id) && atOf(e, t) >= since).length;
  }, [digestEvents, live, since]);
  const summarised = digestEvents?.length;
  const count = summarised === undefined ? undefined : summarised + fresh;
  const title = firstVisit ? "The last 24 hours" : "While you were out";
  const canAsk = events.status === "ready" && question.trim() !== "" && ask.state.status !== "busy";

  return (
    <section className="digest" aria-label={title}>
      <div className="hub-section-head">
        <h2>{title}</h2>
        <span className="muted">{`Since ${sinceText(since, now())}${count !== undefined ? ` · ${count} event${count === 1 ? "" : "s"}` : ""}`}</span>
        <button className="icon refresh" aria-label="Refresh" title="Refresh" onClick={refresh}>
          ↻
        </button>
      </div>
      {events.status === "loading" && <p role="status" className="muted">Loading events…</p>}
      {events.status === "error" && (
        <p role="alert" className="digest-error">
          Couldn't load events: {events.message} <button className="link" onClick={refresh}>Retry</button>
        </p>
      )}
      {count === 0 && <p>{firstVisit ? "Nothing happened in the last 24 hours." : "Nothing happened while you were out."}</p>}
      {summarised === 0 && fresh > 0 && (
        <p>{`Nothing happened before this hub opened. ${fresh === 1 ? "1 event" : `${fresh} events`} since then: see Events.`}</p>
      )}
      {summarised !== 0 && <Answer run={digest.state} retry={digest.retry} kind="digest" firstVisit={firstVisit} />}
      {summarised !== undefined && summarised > 0 && fresh > 0 && (
        <p className="muted small">
          {`${fresh === 1 ? "1 event" : `${fresh} events`} since this summary.`}{" "}
          <button className="link" onClick={refresh}>
            Update it
          </button>
        </p>
      )}
      {asked && ask.state.status !== "idle" && <p className="bubble bubble-question">{asked}</p>}
      <Answer run={ask.state} retry={ask.retry} kind="ask" />
      <form className="digest-ask" onSubmit={onAsk}>
        <input name="question" autoComplete="off"
          aria-label="Ask about your cameras"
          placeholder="Did anything happen in the kitchen today…"
          maxLength={MAX_QUESTION_CHARS}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button type="submit" disabled={!canAsk}>
          Ask
        </button>
      </form>
      <p className="muted digest-note" title={PRIVACY_TITLE}>
        {PRIVACY_NOTE}
      </p>
    </section>
  );
}
