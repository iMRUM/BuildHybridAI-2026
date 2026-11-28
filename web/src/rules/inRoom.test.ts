import { describe, expect, it } from "vitest";
import { inRoom } from "./inRoom";

describe("inRoom", () => {
  it("adds the room to a rule name that does not say where", () => {
    expect(inRoom("Baby crying", "Nursery")).toBe("Baby crying in the Nursery");
  });
  it("does not repeat a room the rule name already names", () => {
    expect(inRoom("Cat on the kitchen counter", "Kitchen")).toBe("Cat on the kitchen counter");
    expect(inRoom("Cat on the kitchen counter", "Kitchen counter")).toBe("Cat on the kitchen counter");
  });
  it("matches whole words only", () => {
    expect(inRoom("Hallway light left on", "Hall")).toBe("Hallway light left on in the Hall");
  });
});
