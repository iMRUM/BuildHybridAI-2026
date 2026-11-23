import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AddSourcePanel } from "./AddSourcePanel";
import type { HubSourceManager } from "./useHubSources";

function setup() {
  const manager = {
    load: vi.fn(),
    list: vi.fn(),
    addLocal: vi.fn(async () => ({})),
    addFile: vi.fn(async () => ({})),
    addRtsp: vi.fn(async () => ({})),
    addWebRtc: vi.fn(async () => ({})),
    provideFile: vi.fn(),
    remove: vi.fn(),
  } as unknown as HubSourceManager & Record<"addLocal" | "addFile" | "addRtsp", ReturnType<typeof vi.fn>>;
  const onAdded = vi.fn();
  const onClose = vi.fn();
  render(<AddSourcePanel manager={manager} hid="h1" canPairPhone onAdded={onAdded} onError={vi.fn()} onClose={onClose} />);
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  type("Name", "Porch cam");
  type("Room", "Porch");
  return { manager, onAdded, onClose, type };
}

describe("AddSourcePanel RTSP row", () => {
  it("offers a go2rtc address, a stream name and a ticked audio box", () => {
    setup();
    expect(screen.getByLabelText("go2rtc address")).toHaveProperty("value", "http://localhost:1984");
    expect(screen.getByLabelText("Stream name")).toHaveProperty("placeholder", "fakecam…");
    expect(screen.getByLabelText("Has audio")).toHaveProperty("checked", true);
  });

  it("adds an RTSP camera when a stream name is given", async () => {
    const { manager, onAdded, onClose, type } = setup();
    type("Stream name", "fakecam");
    fireEvent.click(screen.getByLabelText("Has audio"));
    fireEvent.click(screen.getByRole("button", { name: "Add source" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(manager.addRtsp).toHaveBeenCalledWith({
      name: "Porch cam",
      room: "Porch",
      go2rtcUrl: "http://localhost:1984",
      stream: "fakecam",
      audio: false,
    });
    expect(manager.addLocal).not.toHaveBeenCalled();
    expect(manager.addFile).not.toHaveBeenCalled();
    expect(onAdded).toHaveBeenCalled();
  });

  it("still adds a local source when no stream name is given", async () => {
    const { manager, onClose } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Add source" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(manager.addLocal).toHaveBeenCalled();
    expect(manager.addRtsp).not.toHaveBeenCalled();
  });
});
