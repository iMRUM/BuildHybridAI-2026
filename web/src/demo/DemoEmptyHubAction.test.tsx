import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { DemoEmptyHubAction } from "./DemoEmptyHubAction";

describe("DemoEmptyHubAction", () => {
  it("puts the demo cameras back in a guest's empty hub, then reloads it", async () => {
    const calls: string[] = [];
    render(<DemoEmptyHubAction hid="g1" seed={async (hid) => void calls.push(`seed:${hid}`)} reload={() => calls.push("reload")} />);
    await userEvent.click(screen.getByRole("button", { name: "Add the demo cameras" }));
    expect(calls).toEqual(["seed:g1", "reload"]);
  });
  it("says why when it cannot", async () => {
    render(<DemoEmptyHubAction hid="g1" seed={async () => Promise.reject(new Error("offline"))} reload={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Add the demo cameras" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't start the demo (offline)");
    expect(screen.getByRole("button", { name: "Add the demo cameras" })).toBeEnabled();
  });
});
