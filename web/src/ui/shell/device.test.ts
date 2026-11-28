import { describe, expect, it } from "vitest";
import { isPhone } from "./device";

const nav = (mobile?: boolean) => (mobile === undefined ? {} : { userAgentData: { mobile } }) as unknown as Navigator;
const mq = (coarse: boolean, narrow: boolean) => (q: string) =>
  q.includes("pointer: coarse") ? coarse : q.includes("max-width") ? narrow : false;

describe("isPhone (P78)", () => {
  it("trusts userAgentData.mobile when Chrome gives it", () => {
    expect(isPhone(nav(true), mq(false, false))).toBe(true);
    expect(isPhone(nav(false), mq(true, true))).toBe(false);
  });
  it("without it, a coarse pointer on a narrow screen is a phone", () => {
    expect(isPhone(nav(), mq(true, true))).toBe(true);
  });
  it("a fine pointer or a wide screen is not", () => {
    expect(isPhone(nav(), mq(false, true))).toBe(false);
    expect(isPhone(nav(), mq(true, false))).toBe(false);
  });
});
