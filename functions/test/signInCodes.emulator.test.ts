import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import {
  createSignInCode,
  hashCode,
  MAX_OPEN_CODES,
  redeemSignInCode,
  SIGN_IN_CODE_TTL_MS,
  SignInCodeError,
} from "../src/signInCodes.js";
import type { Caller } from "../src/members.js";

const PROJECT = "hearthguard-2026";
const T0 = 10_000_000_000;
let db: Firestore;
const U1: Caller = { uid: "u1", anonymous: false };
const mint = async (uid: string) => `tok-${uid}`;

async function clear() {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) throw new Error("FIRESTORE_EMULATOR_HOST is not set; run through emulators:exec");
  const res = await fetch(`http://${host}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`clear failed: ${res.status}`);
}

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof SignInCodeError) return e.code;
    throw e;
  }
  return "fulfilled";
}

beforeAll(() => {
  if (!getApps().length) initializeApp({ projectId: PROJECT });
  db = getFirestore();
});

beforeEach(clear);

describe("sign-in codes", () => {
  it("redeems a fresh code for its user's token, storing only the hash", async () => {
    const { code, expiresAt } = await createSignInCode(db, U1, T0);
    expect(expiresAt).toBe(T0 + SIGN_IN_CODE_TTL_MS);
    const snap = await db.collection("signInCodes").doc(hashCode(code)).get();
    expect(snap.exists).toBe(true);
    expect(Object.values(snap.data()!).map(String)).not.toContain(code);
    expect(await redeemSignInCode(db, { code }, mint, T0 + 1000)).toEqual({ token: "tok-u1" });
  });

  it("refuses a second redeem", async () => {
    const { code } = await createSignInCode(db, U1, T0);
    await redeemSignInCode(db, { code }, mint, T0);
    expect(await codeOf(redeemSignInCode(db, { code }, mint, T0))).toBe("code-used");
  });

  it("lets exactly one of two concurrent redeems through", async () => {
    const { code } = await createSignInCode(db, U1, T0);
    const results = await Promise.all([
      codeOf(redeemSignInCode(db, { code }, mint, T0)),
      codeOf(redeemSignInCode(db, { code }, mint, T0)),
    ]);
    expect(results.sort()).toEqual(["code-used", "fulfilled"]);
  });

  it("keeps the code usable when minting the token fails", async () => {
    const { code } = await createSignInCode(db, U1, T0);
    const failing = async () => {
      throw new Error("iam: signBlob denied");
    };
    await expect(redeemSignInCode(db, { code }, failing, T0)).rejects.toThrow("signBlob");
    expect(await redeemSignInCode(db, { code }, mint, T0)).toEqual({ token: "tok-u1" });
  });

  it("refuses an expired code", async () => {
    const { code } = await createSignInCode(db, U1, T0);
    expect(await codeOf(redeemSignInCode(db, { code }, mint, T0 + SIGN_IN_CODE_TTL_MS))).toBe("code-expired");
  });

  it("refuses an unknown code", async () => {
    expect(await codeOf(redeemSignInCode(db, { code: "x".repeat(43) }, mint, T0))).toBe("code-invalid");
  });

  it("keeps a code valid while several pairing QRs are open (each renews every 2 min)", async () => {
    // Three QRs open for 10 minutes, each minting every 2 minutes: ~15 codes alive at once.
    const first = await createSignInCode(db, U1, T0);
    for (let i = 1; i < 15; i++) await createSignInCode(db, U1, T0 + i * 1000);
    expect(await redeemSignInCode(db, { code: first.code }, mint, T0 + 20_000)).toEqual({ token: "tok-u1" });
  });

  it("keeps at most MAX_OPEN_CODES codes per user", async () => {
    for (let i = 0; i < MAX_OPEN_CODES + 1; i++) await createSignInCode(db, U1, T0 + i);
    const mine = await db.collection("signInCodes").where("uid", "==", "u1").get();
    expect(mine.size).toBeLessThanOrEqual(MAX_OPEN_CODES);
  });
});
