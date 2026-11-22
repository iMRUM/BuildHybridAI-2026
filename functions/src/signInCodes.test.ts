import { describe, expect, it } from "vitest";
import type { Firestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { createSignInCode, hashCode, redeemSignInCode, SignInCodeError, toSignInHttpsError } from "./signInCodes.js";

/** A db that fails the test on any use: validation must throw before touching it. */
const noDb = new Proxy({} as Firestore, {
  get() {
    throw new Error("db used before validation");
  },
});
const mint = async (uid: string) => `tok-${uid}`;

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof SignInCodeError) return e.code;
    throw e;
  }
  throw new Error("expected a rejection");
}

describe("createSignInCode validation", () => {
  it("refuses a caller who is not signed in", async () => {
    expect(await codeOf(createSignInCode(noDb, null))).toBe("unauthenticated");
  });
  it("refuses a guest", async () => {
    expect(await codeOf(createSignInCode(noDb, { uid: "g1", anonymous: true }))).toBe("anonymous");
  });
});

describe("redeemSignInCode validation", () => {
  const bad: unknown[] = [undefined, null, {}, { code: "" }, { code: 5 }, { code: "a".repeat(200) }, { code: "has space here!!" }, { code: "short" }];
  it.each(bad.map((b) => [JSON.stringify(b) ?? "undefined", b]))("rejects %s as bad-request", async (_label, data) => {
    expect(await codeOf(redeemSignInCode(noDb, data, mint))).toBe("bad-request");
  });
});

describe("hashCode", () => {
  it("is the hex sha256", () => {
    expect(hashCode("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("toSignInHttpsError", () => {
  it("maps code errors to failed-precondition with the code as message", () => {
    const e = toSignInHttpsError(new SignInCodeError("code-used"));
    expect(e).toBeInstanceOf(HttpsError);
    expect((e as HttpsError).code).toBe("failed-precondition");
    expect((e as HttpsError).message).toBe("code-used");
  });
  it("maps guests to permission-denied and bad input to invalid-argument", () => {
    expect((toSignInHttpsError(new SignInCodeError("anonymous")) as HttpsError).code).toBe("permission-denied");
    expect((toSignInHttpsError(new SignInCodeError("bad-request")) as HttpsError).code).toBe("invalid-argument");
    expect((toSignInHttpsError(new SignInCodeError("unauthenticated")) as HttpsError).code).toBe("unauthenticated");
  });
  it("passes other errors through", () => {
    const e = new Error("x");
    expect(toSignInHttpsError(e)).toBe(e);
  });
});
