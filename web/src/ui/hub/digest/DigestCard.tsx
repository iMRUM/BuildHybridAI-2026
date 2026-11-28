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

function Answer({ run, retry, kind }: { run: Run; retry: () => void; kind: "digest" | "ask" }) {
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
      <p>{answer.text}</p>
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
}: {
  hid: string;
  since: number;
  assistant: TextAssistant;
  list?: ListEvents;
  now?: () => number;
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

  const count = digestEvents?.length;
  const canAsk = events.status === "ready" && question.trim() !== "" && ask.state.status !== "busy";

  return (
    <section className="digest" aria-label="While you were out">
      <div className="hub-section-head">
        <h2>While you were out</h2>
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
      {count === 0 && <p>Nothing happened while you were out.</p>}
      {count !== 0 && <Answer run={digest.state} retry={digest.retry} kind="digest" />}
      {asked && ask.state.status !== "idle" && <p className="bubble bubble-question">{asked}</p>}
      <Answer run={ask.state} retry={ask.retry} kind="ask" />
      <form className="digest-ask" onSubmit={onAsk}>
        <input name="question" autoComplete="off"
          aria-label="Ask about your home"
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
