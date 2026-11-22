import { describe, expect, it } from "vitest";
import { tidyAnswer } from "./tidy";

// P48 eval: Nano greets the owner and appends what the log covers even when told not to.
describe("tidyAnswer", () => {
  it("drops a leading greeting", () => {
    expect(tidyAnswer("Good evening. While you were away, a fall in the Hallway.")).toBe("While you were away, a fall in the Hallway.");
    expect(tidyAnswer("Good evening! Two events.")).toBe("Two events.");
    expect(tidyAnswer("Dear homeowner,\n\nYes, glass broke at 16:30.")).toBe("Yes, glass broke at 16:30.");
    expect(tidyAnswer("Hello! Nothing happened.")).toBe("Nothing happened.");
  });
  it('drops a trailing "the log covers…" sentence unless the answer is "I don\'t know"', () => {
    expect(tidyAnswer("Yes, one fall in the Hallway at 16:00. The log covers the last 24 hours.")).toBe("Yes, one fall in the Hallway at 16:00.");
    expect(tidyAnswer("Yes, a fall. The log covers the last 24 hours, ending at 18:00 on Sat, 21 Nov 2026.")).toBe("Yes, a fall.");
    expect(tidyAnswer("Yes, a fall. This log covers the last 24 hours.")).toBe("Yes, a fall.");
    expect(tidyAnswer("I don't know. The log covers the last 24 hours.")).toBe("I don't know. The log covers the last 24 hours.");
  });
  it("leaves a plain answer alone, and never empties one", () => {
    expect(tidyAnswer("Yes, the baby cried at 17:30.")).toBe("Yes, the baby cried at 17:30.");
    expect(tidyAnswer("Good evening.")).toBe("Good evening.");
    expect(tidyAnswer("  Goodness, a fire.  ")).toBe("Goodness, a fire.");
  });
});
