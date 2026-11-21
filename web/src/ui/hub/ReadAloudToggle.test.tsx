import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { READ_ALOUD_KEY } from "../../actions/runner";
import type { KV } from "../../inference/router/cap";
import { ReadAloudToggle } from "./SoundBanners";

const memKV = (): KV & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
};

describe("ReadAloudToggle", () => {
  it("is on by default and writes the hub setting when switched", () => {
    const kv = memKV();
    render(<ReadAloudToggle kv={kv} />);
    const box = screen.getByLabelText("Read critical alerts aloud") as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    expect(box.checked).toBe(false);
    expect(kv.m.get(READ_ALOUD_KEY)).toBe("off");
    fireEvent.click(box);
    expect(kv.m.get(READ_ALOUD_KEY)).toBe("on");
  });
});
