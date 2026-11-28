import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { AuthProvider } from "./AuthProvider";
import { SignIn } from "./SignIn";

function renderSignIn(codeError: string | null) {
  render(
    <AuthProvider value={{ user: null, loading: false, codeError }}>
      <MemoryRouter initialEntries={["/signin"]}>
        <SignIn signInGoogle={async () => {}} signInGuest={async () => {}} />
      </MemoryRouter>
    </AuthProvider>,
  );
}

describe("SignIn", () => {
  it("shows why a hub sign-in code failed", () => {
    renderSignIn("This sign-in code has expired. Show the pairing QR on your hub again.");
    expect(screen.getByRole("alert").textContent).toBe(
      "This sign-in code has expired. Show the pairing QR on your hub again.",
    );
  });
  it("is always dark (P78)", () => {
    delete document.documentElement.dataset.theme;
    renderSignIn(null);
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
  it("shows no alert without one", () => {
    renderSignIn(null);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
