import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PairPhoneQr } from "./PairPhoneQr";
import { withSignInCode } from "./useSignInCode";

const URL_ = "https://x/node?hid=h&source=s";

describe("withSignInCode", () => {
  it("appends the code as a fragment", () => {
    expect(withSignInCode(URL_, "c1")).toBe(`${URL_}#signin=c1`);
  });
  it("leaves the URL alone without a code", () => {
    expect(withSignInCode(URL_, null)).toBe(URL_);
  });
});

describe("PairPhoneQr sign-in code", () => {
  afterEach(() => vi.useRealTimers());

  it("puts a fresh code in the QR, the link and a note", async () => {
    const toDataUrl = vi.fn(async () => "data:image/png;base64,AAAA");
    render(<PairPhoneQr url={URL_} toDataUrl={toDataUrl} mintCode={async () => ({ code: "c1", expiresAt: Date.now() + 600_000 })} />);
    await waitFor(() => expect(toDataUrl).toHaveBeenLastCalledWith(`${URL_}#signin=c1`));
    expect(screen.getByRole("button", { name: "Copy link" })).toHaveAttribute("data-link", `${URL_}#signin=c1`);
    expect(screen.getByText("Scanning this signs the phone in to your account.")).toBeTruthy();
  });

  it("falls back to the plain link when minting fails", async () => {
    const toDataUrl = vi.fn(async () => "data:image/png;base64,AAAA");
    const mintCode = vi.fn(async () => {
      throw new Error("offline");
    });
    render(<PairPhoneQr url={URL_} toDataUrl={toDataUrl} mintCode={mintCode} />);
    await waitFor(() => expect(mintCode).toHaveBeenCalled());
    await act(async () => {});
    expect(toDataUrl).toHaveBeenLastCalledWith(URL_);
    expect(screen.getByRole("button", { name: "Copy link" })).toHaveAttribute("data-link", URL_);
    expect(screen.queryByText("Scanning this signs the phone in to your account.")).toBeNull();
  });

  it("mints a new code 30 s before the old one expires", async () => {
    vi.useFakeTimers();
    const t0 = Date.now();
    let n = 0;
    const mintCode = vi.fn(async () => ({ code: `c${++n}`, expiresAt: t0 + 90_000 * n }));
    render(<PairPhoneQr url={URL_} toDataUrl={async () => "data:,"} mintCode={mintCode} />);
    await act(async () => {});
    expect(screen.getByRole("button", { name: "Copy link" })).toHaveAttribute("data-link", `${URL_}#signin=c1`);
    await act(async () => vi.advanceTimersByTime(90_000 - 30_000 - 1));
    expect(mintCode).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTime(1));
    expect(mintCode).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Copy link" })).toHaveAttribute("data-link", `${URL_}#signin=c2`);
  });

  it("renews at least every 2 minutes, so a used code doesn't stay on screen", async () => {
    vi.useFakeTimers();
    let n = 0;
    const mintCode = vi.fn(async () => ({ code: `c${++n}`, expiresAt: Date.now() + 600_000 }));
    render(<PairPhoneQr url={URL_} toDataUrl={async () => "data:,"} mintCode={mintCode} />);
    await act(async () => {});
    await act(async () => vi.advanceTimersByTime(120_000 - 1));
    expect(mintCode).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTime(1));
    expect(mintCode).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Copy link" })).toHaveAttribute("data-link", `${URL_}#signin=c2`);
  });

  it("does not mint when given no minter", async () => {
    const toDataUrl = vi.fn(async () => "data:,");
    render(<PairPhoneQr url={URL_} toDataUrl={toDataUrl} mintCode={null} />);
    await act(async () => {});
    expect(toDataUrl).toHaveBeenLastCalledWith(URL_);
  });
});

describe("PairPhoneQr sign-in code, follow-ups", () => {
  afterEach(() => vi.useRealTimers());

  it("draws nothing until the first mint settles, so a quick scan never gets the plain link", async () => {
    const toDataUrl = vi.fn(async () => "data:,");
    let resolve!: (v: { code: string; expiresAt: number }) => void;
    const mintCode = () => new Promise<{ code: string; expiresAt: number }>((r) => (resolve = r));
    render(<PairPhoneQr url={URL_} toDataUrl={toDataUrl} mintCode={mintCode} />);
    await act(async () => {});
    expect(toDataUrl).not.toHaveBeenCalled();
    expect(screen.queryByText(URL_)).toBeNull();
    await act(async () => resolve({ code: "c1", expiresAt: Date.now() + 600_000 }));
    expect(toDataUrl).toHaveBeenCalledExactlyOnceWith(`${URL_}#signin=c1`);
  });

  it("mints a fresh code when the hub tab becomes visible after a minute or more", async () => {
    vi.useFakeTimers();
    let n = 0;
    const mintCode = vi.fn(async () => ({ code: `c${++n}`, expiresAt: Date.now() + 600_000 }));
    render(<PairPhoneQr url={URL_} toDataUrl={async () => "data:,"} mintCode={mintCode} />);
    await act(async () => {});
    const visible = () => act(async () => document.dispatchEvent(new Event("visibilitychange")));
    await visible();
    expect(mintCode).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 61_000); // a sleeping laptop: the clock jumps, no timers fire
    await visible();
    expect(mintCode).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Copy link" })).toHaveAttribute("data-link", `${URL_}#signin=c2`);
  });

  it("backs off after repeated mint failures", async () => {
    vi.useFakeTimers();
    const mintCode = vi.fn(async () => {
      throw new Error("app check");
    });
    render(<PairPhoneQr url={URL_} toDataUrl={async () => "data:,"} mintCode={mintCode} />);
    await act(async () => {});
    expect(mintCode).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTime(60_000));
    expect(mintCode).toHaveBeenCalledTimes(2);
    await act(async () => vi.advanceTimersByTime(60_000));
    expect(mintCode).toHaveBeenCalledTimes(2);
    await act(async () => vi.advanceTimersByTime(60_000));
    expect(mintCode).toHaveBeenCalledTimes(3);
  });
});
