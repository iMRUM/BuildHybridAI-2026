import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../../auth/AuthProvider";
import { db } from "../../../firebase/app";
import { useHousehold } from "../../../household/useHousehold";
import { HouseholdError } from "../../../household/HouseholdError";
import type { HouseholdSettings } from "../../../rules/model";
import { watchRules } from "../../../rules/rulesRepo";
import { firestoreSourcesRepo, SourceManager } from "../../../sources/manager";
import type { LiveSource } from "../../../sources/types";
import { startPipeline, type Pipeline } from "../../../triggers";
import { createFirebaseRouter } from "../firebaseRouter";
import { acquireHubLock } from "../hubLock";
import { HybridCounter } from "../HybridCounter";
import { NanoPauseBanner } from "../NanoPauseBanner";
import type { Router } from "../router";
import type { Decision } from "../stats";
import { useAvailability, useRouterStats } from "../useRouter";

const LOG_SHOWN = 50;
const time = (at: number) => new Date(at).toLocaleTimeString();

/** Developer page for the hybrid loop (P08 Done-when). P09 builds the real hub. */
export function RouterDebugScreen() {
  const { user } = useAuth();
  const household = useHousehold(user);
  if (household.status === "error") return <HouseholdError state={household} />;
  if (household.status !== "ready" || !user) return <p className="muted">Loading household…</p>;
  return <Live hid={user.uid} settings={household.household.settings} />;
}

type Running = { router: Router; manager: SourceManager; pipes: Map<string, Pipeline>; sources: LiveSource[] };

function Live({ hid, settings }: { hid: string; settings: HouseholdSettings }) {
  const [locked, setLocked] = useState(false);
  const [running, setRunning] = useState<Running | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let cleanup = () => {};
    (async () => {
      const lock = await acquireHubLock(hid);
      if (cancelled) return lock?.release();
      if (!lock) return setLocked(true);
      const router = await createFirebaseRouter(hid);
      const manager = new SourceManager(firestoreSourcesRepo(db, hid));
      const pipes = new Map<string, Pipeline>();
      const unsubRules = watchRules(db, hid, (rules) => router.setRules(rules));
      cleanup = () => {
        unsubRules();
        router.stop();
        pipes.forEach((p) => p.stop());
        manager.list().forEach((s) => s.stop());
        lock.release();
      };
      if (cancelled) return cleanup();
      await router.start();
      const sources = await manager.load();
      for (const s of sources) {
        if (s.status() === "needs-input") continue;
        const p = await startPipeline(s);
        pipes.set(s.id, p);
        router.attach({ source: s, pipeline: p });
      }
      if (!cancelled) setRunning({ router, manager, pipes, sources });
    })().catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [hid]);

  useEffect(() => running?.router.setSettings(settings), [running, settings]);

  const provideFile = async (id: string, file: File) => {
    if (!running) return;
    const s = running.manager.provideFile(id, file);
    if (!s) return;
    const p = await startPipeline(s);
    running.pipes.get(id)?.stop();
    running.pipes.set(id, p);
    running.router.attach({ source: s, pipeline: p });
    setRunning({ ...running, sources: running.manager.list() });
  };

  return (
    <RouterDebugBody
      locked={locked}
      error={error}
      router={running?.router}
      sources={running?.sources}
      pipes={running?.pipes}
      onFile={provideFile}
    />
  );
}

type BodyProps = {
  locked?: boolean;
  error?: string | null;
  router?: Router;
  sources?: LiveSource[];
  pipes?: Map<string, Pipeline>;
  onFile?: (id: string, f: File) => void;
};

export function RouterDebugBody({ locked, error, router, sources = [], pipes, onFile }: BodyProps) {
  return (
    <>
      <h1>Hybrid router (debug)</h1>
      <p className="muted">
        Add sources on <Link to="/debug/triggers">Triggers</Link>. Add <code>?nano=off</code> to test the pause and
        cloud vision consent.
      </p>
      {locked && <p className="error">The hub is already running in another tab.</p>}
      {error && <p className="error">{error}</p>}
      {router && <RouterPanel router={router} sources={sources} pipes={pipes} onFile={onFile} />}
      {!router && !locked && !error && <p className="muted">Starting…</p>}
    </>
  );
}

function RouterPanel({ router, sources, pipes, onFile }: Required<Pick<BodyProps, "router" | "sources">> & BodyProps) {
  const stats = useRouterStats(router);
  const avail = useAvailability(router);
  return (
    <>
      <NanoPauseBanner router={router} />
      <section className="card">
        <HybridCounter router={router} />
        <p className="muted">
          State <strong>{stats.state}</strong> · Nano {avail} · queue {stats.queueDepth} · {stats.device.failures} failed
          checks · {stats.cloud.capped} capped · {stats.cloud.spaced} held back · {stats.cloud.tokens} cloud tokens
        </p>
      </section>
      {sources.map((s) => (
        <SourceTile key={s.id} router={router} source={s} pipe={pipes?.get(s.id)} onFile={onFile} />
      ))}
      <section className="card">
        <h2>Decisions</h2>
        <ol className="log">
          {stats.log.slice(0, LOG_SHOWN).map((d, i) => (
            <DecisionRow key={`${d.at}-${i}`} d={d} />
          ))}
        </ol>
      </section>
    </>
  );
}

function SourceTile({ router, source, pipe, onFile }: { router: Router; source: LiveSource; pipe?: Pipeline; onFile?: BodyProps["onFile"] }) {
  useRouterStats(router); // re-render with each decision
  const last = router.lastFrame(source.id);
  return (
    <section className="card">
      <h3>
        {source.name} <span className="muted">({source.room} · {source.status()})</span>
      </h3>
      {source.status() === "needs-input" && source.kind === "file" && (
        <label>
          Pick the video file again{" "}
          <input type="file" accept="video/*" onChange={(e) => e.target.files?.[0] && onFile?.(source.id, e.target.files[0])} />
        </label>
      )}
      {pipe && source.modalities.includes("video") && (
        <button type="button" onClick={() => void pipe.forceHeartbeat()}>
          Check now
        </button>
      )}
      {last ? (
        <p>
          {time(last.at)} · person {last.personPresent ? "present" : "not seen"} ·{" "}
          {last.answers.map((a) => `Q${a.q} ${a.match ? "yes" : "no"} ${a.confidence.toFixed(2)} ${a.note}`).join(" · ")}
        </p>
      ) : (
        <p className="muted">No check yet.</p>
      )}
    </section>
  );
}

function DecisionRow({ d }: { d: Decision }) {
  return (
    <li>
      {time(d.at)} <strong className={`badge ${d.where}`}>{d.where === "device" ? "on-device" : "cloud"}</strong> {d.kind}{" "}
      · {d.sourceName} · {d.ruleIds.join(", ") || "–"} · <strong>{d.outcome}</strong>
      {d.latencyMs !== null && ` · ${(d.latencyMs / 1000).toFixed(1)} s`}
      {d.framesSent > 0 && ` · ${d.framesSent} frame${d.framesSent === 1 ? "" : "s"} sent`}
      {d.reason && ` · ${d.reason}`}
    </li>
  );
}
