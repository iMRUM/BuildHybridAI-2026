import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "./AuthProvider";
import { SignIn } from "./SignIn";
import { POPUP_HINT_MS, SignInHint, useSignInHint } from "./SignInHint";

afterEach(() => vi.useRealTimers());
const never = () => new Promise<never>(() => {});

describe("useSignInHint", () => {
  it("shows the hint once the popup has been pending for 20 s", async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useSignInHint());
    act(() => void result.current.watch(never()));
    await act(async () => vi.advanceTimersByTime(POPUP_HINT_MS - 1));
    expect(result.current.hint).toBe(false);
    await act(async () => vi.advanceTimersByTime(1));
    expect(result.current.hint).toBe(true);
  });

  it("shows the hint when the popup closes without signing in", async () => {
    const { result } = renderHook(() => useSignInHint());
    await act(async () => {
      await result.current.watch(Promise.reject({ code: "auth/popup-closed-by-user" })).catch(() => {});
    });
    expect(result.current.hint).toBe(true);
  });

  it("stays quiet for a network failure or a success", async () => {
    const { result } = renderHook(() => useSignInHint());
    await act(async () => {
      await result.current.watch(Promise.reject({ code: "auth/network-request-failed" })).catch(() => {});
    });
    expect(result.current.hint).toBe(false);
    await act(async () => {
      await result.current.watch(Promise.resolve(1));
    });
    expect(result.current.hint).toBe(false);
  });

  it("passes the result and the error through", async () => {
    const { result } = renderHook(() => useSignInHint());
    await expect(result.current.watch(Promise.resolve(7))).resolves.toBe(7);
    await expect(result.current.watch(Promise.reject(new Error("x")))).rejects.toThrow("x");
  });
});

describe("SignInHint", () => {
  it("suggests the hub QR and Incognito, with a copy button", () => {
    render(<SignInHint url="https://h.test/signin" />);
    expect(screen.getByText(/Scan the pairing QR on your hub to sign in, or open this page in an Incognito tab\./)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
  });
  it("leaves out the hub QR for an invite", () => {
    render(<SignInHint url="https://h.test/join/a/b" qr={false} />);
    expect(screen.queryByText(/pairing QR/)).toBeNull();
    expect(screen.getByText(/Open this page in an Incognito tab/)).toBeTruthy();
  });
  it("copies the link", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    render(<SignInHint url="https://h.test/signin" />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy link" })));
    expect(writeText).toHaveBeenCalledWith("https://h.test/signin");
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    vi.unstubAllGlobals();
  });
});

describe("SignIn with a stalled popup", () => {
  it("shows the hint after 20 s", async () => {
    vi.useFakeTimers();
    render(
      <AuthProvider value={{ user: null, loading: false, codeError: null }}>
        <MemoryRouter initialEntries={["/signin"]}>
          <SignIn signInGoogle={never} signInGuest={async () => {}} />
        </MemoryRouter>
      </AuthProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Sign in with Google" }));
    expect(screen.queryByText(/Incognito/)).toBeNull();
    await act(async () => vi.advanceTimersByTime(POPUP_HINT_MS));
    expect(screen.getByText(/Incognito/)).toBeTruthy();
  });
});
