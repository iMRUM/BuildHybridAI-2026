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
    expect(screen.getByText(`${URL_}#signin=c1`)).toBeTruthy();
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
    expect(screen.getByText(URL_)).toBeTruthy();
    expect(screen.queryByText("Scanning this signs the phone in to your account.")).toBeNull();
  });

  it("mints a new code 30 s before the old one expires", async () => {
    vi.useFakeTimers();
    const t0 = Date.now();
    let n = 0;
    const mintCode = vi.fn(async () => ({ code: `c${++n}`, expiresAt: t0 + 90_000 * n }));
    render(<PairPhoneQr url={URL_} toDataUrl={async () => "data:,"} mintCode={mintCode} />);
    await act(async () => {});
    expect(screen.getByText(`${URL_}#signin=c1`)).toBeTruthy();
    await act(async () => vi.advanceTimersByTime(90_000 - 30_000 - 1));
    expect(mintCode).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTime(1));
    expect(mintCode).toHaveBeenCalledTimes(2);
    expect(screen.getByText(`${URL_}#signin=c2`)).toBeTruthy();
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
    expect(screen.getByText(`${URL_}#signin=c2`)).toBeTruthy();
  });

  it("does not mint when given no minter", async () => {
    const toDataUrl = vi.fn(async () => "data:,");
    render(<PairPhoneQr url={URL_} toDataUrl={toDataUrl} mintCode={null} />);
    await act(async () => {});
    expect(toDataUrl).toHaveBeenLastCalledWith(URL_);
  });
});
