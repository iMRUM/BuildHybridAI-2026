import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { demoEvents } from "../../../inference/text/fixtures";
import type { TextAnswer, TextAssistant } from "../../../inference/text";
import { DigestCard, PRIVACY_NOTE } from "./DigestCard";

const NOW = Date.UTC(2026, 10, 21, 18, 0);
const SINCE = NOW - 6 * 3_600_000 - 50 * 60_000;

function assistant(...answers: (TextAnswer | Error)[]): TextAssistant & { ask: ReturnType<typeof vi.fn> } {
  const ask = vi.fn(async (_p: string) => {
    const a = answers.length > 1 ? answers.shift()! : answers[0];
    if (a instanceof Error) throw a;
    return a;
  });
  return { ask };
}

const list = (events = demoEvents(NOW)) => vi.fn(async () => events);
const ok = (text: string, source: TextAnswer["source"] = "device"): TextAnswer => ({ text, source, latencyMs: 900 });

function renderCard(a: TextAssistant, l = list()) {
  return render(<DigestCard hid="h1" since={SINCE} assistant={a} list={l} now={() => NOW} />);
}

describe("DigestCard", () => {
  it("renders digest with device label", async () => {
    const a = assistant(ok("A fire in the Kitchen was escalated."));
    renderCard(a);
    expect(await screen.findByText("A fire in the Kitchen was escalated.")).toBeInTheDocument();
    expect(screen.getByText("On-device · Gemini Nano")).toHaveClass("where-badge", "where-device");
    expect(screen.getByRole("region", { name: "While you were out" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "While you were out" })).toBeInTheDocument();
    expect(screen.getByText(/7 events/)).toBeInTheDocument();
    expect(a.ask).toHaveBeenCalledTimes(1);
    expect(a.ask.mock.calls[0][0]).toContain("Kitchen 4");
  });

  it("the digest and Ask are logged under their own cost kinds (P50)", async () => {
    const a = assistant(ok("digest"), ok("answer"));
    renderCard(a);
    await screen.findByText("digest");
    fireEvent.change(screen.getByRole("textbox", { name: "Ask about your home" }), { target: { value: "Anything in the kitchen?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    await screen.findByText("answer");
    expect(a.ask.mock.calls[0][1]).toEqual({ kind: "digest" });
    expect(a.ask.mock.calls[1][1]).toEqual({ kind: "ask" });
  });

  it("shows the answer without a greeting or a trailing log-window sentence (P48)", async () => {
    renderCard(assistant(ok("Good evening. A fire in the Kitchen was escalated. The log covers the last 24 hours.")));
    expect(await screen.findByText("A fire in the Kitchen was escalated.")).toBeInTheDocument();
  });

  it("cloud label", async () => {
    renderCard(assistant(ok("All quiet.", "cloud")));
    expect(await screen.findByText("Cloud · Gemini")).toHaveClass("where-badge", "where-cloud");
  });

  it("empty window", async () => {
    const a = assistant(ok("x"));
    renderCard(a, list([]));
    expect(await screen.findByText("Nothing happened while you were away.")).toBeInTheDocument();
    expect(a.ask).not.toHaveBeenCalled();
  });

  it("empty question does not call", async () => {
    const a = assistant(ok("digest"));
    renderCard(a);
    await screen.findByText("digest");
    const box = screen.getByRole("textbox", { name: "Ask about your home" });
    const btn = screen.getByRole("button", { name: "Ask" });
    expect(btn).toBeDisabled();
    fireEvent.change(box, { target: { value: "   " } });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(a.ask).toHaveBeenCalledTimes(1);
  });

  it("ask sends question", async () => {
    const a = assistant(ok("digest"), ok("Yes, in the Hallway.", "cloud"));
    renderCard(a);
    await screen.findByText("digest");
    fireEvent.change(screen.getByRole("textbox", { name: "Ask about your home" }), { target: { value: "Was there a fall?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText("Yes, in the Hallway.")).toBeInTheDocument();
    const p = a.ask.mock.calls[1][0] as string;
    expect(p).toContain("<question>Was there a fall?</question>");
    expect(p).toContain("<log>");
    expect(screen.getByText("Cloud · Gemini")).toBeInTheDocument();
  });

  it("shows error and retry", async () => {
    const a = assistant(new Error("offline"), ok("Recovered."));
    renderCard(a);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't get an answer: offline");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Recovered.")).toBeInTheDocument();
  });

  it("events load error shows retry", async () => {
    const l = vi.fn().mockRejectedValueOnce(new Error("permission-denied")).mockResolvedValue(demoEvents(NOW));
    renderCard(assistant(ok("digest")), l);
    expect(await screen.findByRole("alert")).toHaveTextContent("permission-denied");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("digest")).toBeInTheDocument();
  });

  it("refresh re-fetches and re-asks", async () => {
    const a = assistant(ok("first"), ok("second"));
    const l = list();
    renderCard(a, l);
    await screen.findByText("first");
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText("second")).toBeInTheDocument();
    await waitFor(() => expect(l).toHaveBeenCalledTimes(2));
  });

  it("re-render with a new inline now does not re-ask", async () => {
    const a = assistant(ok("digest"));
    const l = list();
    const { rerender } = render(<DigestCard hid="h1" since={SINCE} assistant={a} list={l} now={() => NOW} />);
    await screen.findByText("digest");
    rerender(<DigestCard hid="h1" since={SINCE} assistant={a} list={l} now={() => NOW + 1} />);
    rerender(<DigestCard hid="h1" since={SINCE} assistant={a} list={l} now={() => NOW + 2} />);
    await screen.findByText("digest");
    expect(a.ask).toHaveBeenCalledTimes(1);
  });

  it("ask re-fetches events so it sees what happened after the card loaded", async () => {
    const a = assistant(ok("digest"), ok("A fire."));
    const l = vi.fn().mockResolvedValueOnce([demoEvents(NOW)[0]]).mockResolvedValue(demoEvents(NOW));
    renderCard(a, l);
    await screen.findByText("digest");
    fireEvent.change(screen.getByRole("textbox", { name: "Ask about your home" }), { target: { value: "Anything in the kitchen?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText("A fire.")).toBeInTheDocument();
    expect(l).toHaveBeenCalledTimes(2);
    expect(a.ask.mock.calls[1][0]).toContain("Kitchen 4");
  });

  it("a new since (tab shown again) re-fetches and re-asks the digest", async () => {
    const a = assistant(ok("first"), ok("second"));
    const l = list();
    const { rerender } = render(<DigestCard hid="h1" since={SINCE} assistant={a} list={l} now={() => NOW} />);
    await screen.findByText("first");
    rerender(<DigestCard hid="h1" since={NOW - 3_600_000} assistant={a} list={l} now={() => NOW} />);
    expect(await screen.findByText("second")).toBeInTheDocument();
    expect(l).toHaveBeenCalledTimes(2);
  });

  it("privacy note", async () => {
    renderCard(assistant(ok("x")));
    expect(screen.getByText(PRIVACY_NOTE)).toBeInTheDocument();
    expect(PRIVACY_NOTE).toBe("Uses event text only, never camera frames. Without on-device AI, the text is sent to Gemini in the cloud.");
  });
});
