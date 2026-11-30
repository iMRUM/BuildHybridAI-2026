import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Timestamp } from "firebase/firestore";
import { describe, expect, it, vi } from "vitest";
import { demoEvents } from "../../../inference/text/fixtures";
import type { AskOptions, TextAnswer, TextAssistant } from "../../../inference/text";
import { CapReachedError } from "../../../inference/router/cap";
import { DigestCard, PRIVACY_NOTE } from "./DigestCard";

const NOW = Date.UTC(2026, 10, 21, 18, 0);
const SINCE = NOW - 6 * 3_600_000 - 50 * 60_000;

function assistant(...answers: (TextAnswer | Error)[]): TextAssistant & { ask: ReturnType<typeof vi.fn> } {
  const ask = vi.fn(async (_p: string, _o?: AskOptions) => {
    const a = answers.length > 1 ? answers.shift()! : answers[0];
    if (a instanceof Error) throw a;
    return a;
  });
  return { ask };
}

const list = (events = demoEvents(NOW)) => vi.fn(async () => events);
const ok = (text: string, source: TextAnswer["source"] = "device"): TextAnswer => ({ text, source, latencyMs: 900 });
// P56: the model returns a pick; the card shows the app's sentences.
const pick = (lines: number[], source: TextAnswer["source"] = "device") => ok(JSON.stringify({ answer: "events", lines }), source);
const none = (source: TextAnswer["source"] = "device") => ok('{"answer":"none","lines":[]}', source);
const unknown = (source: TextAnswer["source"] = "device") => ok('{"answer":"unknown","lines":[]}', source);
const TOTALS = /events? while you were out/;
const NOTHING = "Nothing was detected for that in the last 24 hours.";
const DONT_KNOW = /^I don't know\./;

function renderCard(a: TextAssistant, l = list()) {
  return render(<DigestCard hid="h1" since={SINCE} assistant={a} list={l} now={() => NOW} />);
}

describe("DigestCard", () => {
  it("renders the digest from the picked lines with the device label", async () => {
    const a = assistant(pick([1]));
    renderCard(a);
    const p = await screen.findByText(TOTALS);
    expect(p).toHaveTextContent(/Baby crying in the Nursery at \d\d:00/);
    expect(screen.getByText("Written on this laptop")).toHaveClass("where-badge", "where-device");
    expect(p.closest(".bubble")).toHaveClass("bubble-answer");
    expect(screen.getByRole("region", { name: "While you were out" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "While you were out" })).toBeInTheDocument();
    expect(screen.getByText(/7 events ·|· 7 events/)).toBeInTheDocument();
    expect(a.ask).toHaveBeenCalledTimes(1);
    expect(a.ask.mock.calls[0][0]).toContain("Kitchen 4");
    expect(a.ask.mock.calls[0][1]?.json).toBeDefined();
  });

  it("the digest and Ask are logged under their own cost kinds (P50)", async () => {
    const a = assistant(pick([1]), none());
    renderCard(a);
    await screen.findByText(TOTALS);
    fireEvent.change(screen.getByRole("textbox", { name: "Ask about your cameras" }), { target: { value: "Anything in the garage?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    await screen.findByText(NOTHING);
    expect(a.ask.mock.calls[0][1]?.kind).toBe("digest");
    expect(a.ask.mock.calls[1][1]?.kind).toBe("ask");
  });

  it("a bad pick is retried in the cloud and labelled Cloud (P56)", async () => {
    const a = assistant(ok("garbage"), pick([1], "cloud"));
    renderCard(a);
    expect(await screen.findByText(TOTALS)).toBeInTheDocument();
    expect(screen.getByText("Written in the cloud")).toHaveClass("where-badge", "where-cloud");
    expect(a.ask).toHaveBeenCalledTimes(2);
    expect(a.ask.mock.calls[1][1]?.forceCloud).toBe(true);
  });

  it("only false alarms: written from the log, no model call, labelled so (final review)", async () => {
    const a = assistant(pick([1]));
    renderCard(a, list(demoEvents(NOW).filter((e) => e.status === "dismissed")));
    expect(await screen.findByText(/false alarm avoided while you were out/)).toBeInTheDocument();
    // Written from the log, no model: no chip (P78).
    expect(screen.queryByText(/Written (on this laptop|in the cloud)/)).toBeNull();
    expect(a.ask).not.toHaveBeenCalled();
  });

  it("empty window", async () => {
    const a = assistant(none());
    renderCard(a, list([]));
    expect(await screen.findByText("Nothing happened while you were out.")).toBeInTheDocument();
    expect(a.ask).not.toHaveBeenCalled();
  });

  it("empty question does not call", async () => {
    const a = assistant(pick([1]));
    renderCard(a);
    await screen.findByText(TOTALS);
    const box = screen.getByRole("textbox", { name: "Ask about your cameras" });
    const btn = screen.getByRole("button", { name: "Ask" });
    expect(btn).toBeDisabled();
    fireEvent.change(box, { target: { value: "   " } });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(a.ask).toHaveBeenCalledTimes(1);
  });

  it("ask sends the question and shows the grounded answer", async () => {
    const a = assistant(pick([1]), unknown("cloud"));
    renderCard(a);
    await screen.findByText(TOTALS);
    fireEvent.change(screen.getByRole("textbox", { name: "Ask about your cameras" }), { target: { value: "Did I lock the door?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText(DONT_KNOW)).toBeInTheDocument();
    const p = a.ask.mock.calls[1][0] as string;
    expect(p).toContain("<question>Did I lock the door?</question>");
    expect(p).toContain("<log>");
    expect(screen.getByText("Answered in the cloud")).toHaveClass("where-badge", "where-cloud");
    const q = screen.getByText("Did I lock the door?");
    expect(q).toHaveClass("bubble", "bubble-question");
    expect(screen.getByText(DONT_KNOW).closest(".bubble")).toHaveClass("bubble-answer");
  });

  it("a second question replaces the first pair (P78)", async () => {
    const a = assistant(pick([1]), unknown("cloud"), unknown("device"));
    renderCard(a);
    await screen.findByText(TOTALS);
    const box = screen.getByRole("textbox", { name: "Ask about your cameras" });
    fireEvent.change(box, { target: { value: "Did I lock the door?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    await screen.findByText("Answered in the cloud");
    fireEvent.change(box, { target: { value: "Is the cat in?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText("Answered on this laptop")).toBeInTheDocument();
    expect(screen.queryByText("Did I lock the door?")).toBeNull();
    expect(screen.getByText("Is the cat in?")).toHaveClass("bubble-question");
    expect(screen.getAllByText(DONT_KNOW)).toHaveLength(1);
  });

  it("Refresh is a small ↻ by the since time (P78)", async () => {
    renderCard(assistant(none()));
    const btn = await screen.findByRole("button", { name: "Refresh" });
    expect(btn).toHaveTextContent("↻");
  });

  it("shows error and retry", async () => {
    const a = assistant(new Error("offline"), pick([1]));
    renderCard(a);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't get an answer: offline");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(TOTALS)).toBeInTheDocument();
  });

  it("two unreadable picks show the error with Retry", async () => {
    const a = assistant(ok("garbage"), ok("still garbage"), pick([1]));
    renderCard(a);
    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't be read/);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(TOTALS)).toBeInTheDocument();
  });

  it("events load error shows retry", async () => {
    const l = vi.fn().mockRejectedValueOnce(new Error("permission-denied")).mockResolvedValue(demoEvents(NOW));
    renderCard(assistant(pick([1])), l);
    expect(await screen.findByRole("alert")).toHaveTextContent("permission-denied");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText(TOTALS)).toBeInTheDocument();
  });

  it("refresh re-fetches and re-asks", async () => {
    const a = assistant(none(), pick([1]));
    const l = list();
    renderCard(a, l);
    expect(await screen.findByText(TOTALS)).not.toHaveTextContent("Baby crying in the Nursery");
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText(/Baby crying in the Nursery/)).toBeInTheDocument();
    await waitFor(() => expect(l).toHaveBeenCalledTimes(2));
  });

  it("re-render with a new inline now does not re-ask", async () => {
    const a = assistant(pick([1]));
    const l = list();
    const { rerender } = render(<DigestCard hid="h1" since={SINCE} assistant={a} list={l} now={() => NOW} />);
    await screen.findByText(TOTALS);
    rerender(<DigestCard hid="h1" since={SINCE} assistant={a} list={l} now={() => NOW + 1} />);
    rerender(<DigestCard hid="h1" since={SINCE} assistant={a} list={l} now={() => NOW + 2} />);
    await screen.findByText(TOTALS);
    expect(a.ask).toHaveBeenCalledTimes(1);
  });

  it("ask re-fetches events so it sees what happened after the card loaded", async () => {
    const a = assistant(pick([1]), none());
    const l = vi.fn().mockResolvedValueOnce([demoEvents(NOW)[0]]).mockResolvedValue(demoEvents(NOW));
    renderCard(a, l);
    await screen.findByText(TOTALS);
    fireEvent.change(screen.getByRole("textbox", { name: "Ask about your cameras" }), { target: { value: "Anything in the garage?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText(NOTHING)).toBeInTheDocument();
    expect(l).toHaveBeenCalledTimes(2);
    expect(a.ask.mock.calls[1][0]).toContain("Kitchen 4");
  });

  it("a new since (tab shown again) re-fetches and re-asks the digest", async () => {
    const a = assistant(none(), pick([1]));
    const l = list();
    const { rerender } = render(<DigestCard hid="h1" since={SINCE} assistant={a} list={l} now={() => NOW} />);
    await screen.findByText(TOTALS);
    rerender(<DigestCard hid="h1" since={NOW - 3_600_000} assistant={a} list={l} now={() => NOW} />);
    expect(await screen.findByText(/Baby crying in the Nursery/)).toBeInTheDocument();
    expect(l).toHaveBeenCalledTimes(2);
  });

  it("a cloud paused by the owner says so in the digest, not 'tomorrow' (P58)", async () => {
    renderCard(assistant(new CapReachedError("paused")));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't get an answer: Cloud AI is paused by the owner.");
    expect(alert.textContent).not.toMatch(/tomorrow/);
  });

  it("privacy note", async () => {
    renderCard(assistant(pick([1])));
    expect(screen.getByText(PRIVACY_NOTE)).toBeInTheDocument();
    expect(PRIVACY_NOTE).toBe("Reads event text only, never camera frames.");
  });

  it("Ask placeholder ends with an ellipsis (P43)", async () => {
    renderCard(assistant(none()));
    const box = await screen.findByRole("textbox");
    expect(box.getAttribute("placeholder")).toBe("Did anything happen in the kitchen today…");
  });
  it("keeps the model name untranslated (P43)", async () => {
    renderCard(assistant(pick([1])));
    await screen.findByText(TOTALS);
    expect(screen.getByText("Gemini Nano").getAttribute("translate")).toBe("no");
  });
});

describe("DigestCard counts honestly (critique 2026-11-28)", () => {
  const fire = (id: string, at: number) => ({ ...demoEvents(NOW)[0]!, id, createdAt: Timestamp.fromMillis(at) });

  it("never says nothing happened beside events that came in after it loaded", async () => {
    render(<DigestCard hid="h1" since={SINCE} assistant={assistant(pick([1]))} list={list([])} now={() => NOW} live={[fire("new1", NOW - 5_000), fire("new2", NOW - 1_000)]} />);
    expect(await screen.findByText("Nothing happened before this hub opened. 2 events since then: see Events.")).toBeInTheDocument();
    expect(screen.queryByText("Nothing happened while you were out.")).toBeNull();
    expect(screen.getByText(/· 2 events/)).toBeInTheDocument();
  });

  it("offers to update a summary that newer events have overtaken", async () => {
    const events = demoEvents(NOW);
    render(<DigestCard hid="h1" since={SINCE} assistant={assistant(pick([1]))} list={list(events)} now={() => NOW} live={[fire("new1", NOW - 5_000), ...events]} />);
    await screen.findByText(TOTALS);
    expect(screen.getByText(/^1 event since this summary\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update it" })).toBeInTheDocument();
  });

  it("a first visit is titled the last 24 hours, not while you were out", async () => {
    render(<DigestCard hid="h1" since={SINCE} assistant={assistant(pick([1]))} list={list([])} now={() => NOW} firstVisit />);
    expect(screen.getByRole("region", { name: "The last 24 hours" })).toBeInTheDocument();
    expect(await screen.findByText("Nothing happened in the last 24 hours.")).toBeInTheDocument();
  });
});
