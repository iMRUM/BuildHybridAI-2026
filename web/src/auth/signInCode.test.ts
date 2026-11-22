import { describe, expect, it, vi } from "vitest";
import { oncePerPage, readSignInCode, redeemFromUrl, SIGN_IN_CODE_TEXT, signInCodeErrorKey, stripSignInCode } from "./signInCode";

describe("readSignInCode", () => {
  it("reads the signin fragment param", () => {
    expect(readSignInCode("#signin=abc")).toBe("abc");
    expect(readSignInCode("#a=1&signin=abc")).toBe("abc");
  });
  it("is null without a code", () => {
    expect(readSignInCode("")).toBeNull();
    expect(readSignInCode("#signin=")).toBeNull();
    expect(readSignInCode("#x=1")).toBeNull();
  });
});

describe("stripSignInCode", () => {
  it("drops the fragment when the code was all of it", () => {
    expect(stripSignInCode({ pathname: "/node", search: "?hid=h", hash: "#signin=abc" })).toBe("/node?hid=h");
  });
  it("keeps other fragment params", () => {
    expect(stripSignInCode({ pathname: "/node", search: "?hid=h", hash: "#a=1&signin=abc" })).toBe("/node?hid=h#a=1");
  });
});

describe("signInCodeErrorKey", () => {
  it("reads the code the callable puts in the message", () => {
    expect(signInCodeErrorKey({ code: "functions/failed-precondition", message: "code-expired" })).toBe("code-expired");
    expect(signInCodeErrorKey({ code: "functions/invalid-argument", message: "bad-request" })).toBe("code-invalid");
  });
  it("is offline when the function is unreachable", () => {
    expect(signInCodeErrorKey({ code: "functions/unavailable", message: "x" })).toBe("offline");
  });
  it("is other for anything else", () => {
    expect(signInCodeErrorKey(new Error("boom"))).toBe("other");
  });
});

function deps(hash: string, redeem = vi.fn(async () => ({ token: "t1" }))) {
  return {
    hash,
    url: { pathname: "/node", search: "?hid=h&source=s", hash },
    redeem,
    signIn: vi.fn(async () => undefined),
    replaceUrl: vi.fn(),
  };
}

describe("redeemFromUrl", () => {
  it("signs in with the token and strips the code", async () => {
    const d = deps("#signin=c1");
    expect(await redeemFromUrl(d)).toBeNull();
    expect(d.redeem).toHaveBeenCalledWith("c1");
    expect(d.signIn).toHaveBeenCalledWith("t1");
    expect(d.replaceUrl).toHaveBeenCalledExactlyOnceWith("/node?hid=h&source=s");
  });
  it("returns the reason and still strips the code when redeem fails", async () => {
    const d = deps(
      "#signin=c1",
      vi.fn(async () => {
        throw { code: "functions/failed-precondition", message: "code-used" };
      }),
    );
    expect(await redeemFromUrl(d)).toBe(SIGN_IN_CODE_TEXT["code-used"]);
    expect(d.signIn).not.toHaveBeenCalled();
    expect(d.replaceUrl).toHaveBeenCalledExactlyOnceWith("/node?hid=h&source=s");
  });
  it("returns a reason when the token sign-in fails", async () => {
    const d = deps("#signin=c1");
    d.signIn.mockRejectedValueOnce(new Error("bad token"));
    expect(await redeemFromUrl(d)).toBe(SIGN_IN_CODE_TEXT.other);
    expect(d.replaceUrl).toHaveBeenCalledOnce();
  });
  it("does nothing without a code", async () => {
    const d = deps("");
    expect(await redeemFromUrl(d)).toBeNull();
    expect(d.redeem).not.toHaveBeenCalled();
    expect(d.replaceUrl).not.toHaveBeenCalled();
  });
});

describe("oncePerPage", () => {
  it("runs the redeem once and shares its result (React StrictMode mounts twice)", async () => {
    const fn = vi.fn(async () => "why");
    const once = oncePerPage(fn);
    const [a, b] = await Promise.all([once(), once()]);
    expect(fn).toHaveBeenCalledOnce();
    expect([a, b]).toEqual(["why", "why"]);
  });
});
