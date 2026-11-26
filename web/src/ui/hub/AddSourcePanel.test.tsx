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
    addStream: vi.fn(async () => ({})),
    addWebRtc: vi.fn(async () => ({})),
    provideFile: vi.fn(),
    remove: vi.fn(),
  } as unknown as HubSourceManager & Record<"addLocal" | "addFile" | "addRtsp" | "addStream", ReturnType<typeof vi.fn>>;
  const onAdded = vi.fn();
  const onClose = vi.fn();
  const onError = vi.fn();
  render(<AddSourcePanel manager={manager} hid="h1" canPairPhone onAdded={onAdded} onError={onError} onClose={onClose} />);
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  type("Name", "Porch cam");
  type("Room", "Porch");
  return { manager, onAdded, onClose, onError, type };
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

describe("AddSourcePanel Stream URL", () => {
  it("a pasted stream URL calls addStream with name, room, url, audio and the default go2rtc address", async () => {
    const { manager, onClose, type } = setup();
    type("Stream URL", " rtmp://127.0.0.1:1935/rtmpcam ");
    fireEvent.click(screen.getByRole("button", { name: "Add source" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(manager.addStream).toHaveBeenCalledWith({
      name: "Porch cam",
      room: "Porch",
      url: " rtmp://127.0.0.1:1935/rtmpcam ",
      audio: true,
      go2rtcUrl: "http://localhost:1984",
    });
    expect(manager.addRtsp).not.toHaveBeenCalled();
    expect(manager.addLocal).not.toHaveBeenCalled();
  });

  it("the go2rtc address can be changed", async () => {
    const { manager, onClose, type } = setup();
    type("Stream URL", "rtsp://h/1");
    type("go2rtc address", "http://localhost:2000");
    fireEvent.click(screen.getByRole("button", { name: "Add source" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(manager.addStream).toHaveBeenCalledWith(expect.objectContaining({ go2rtcUrl: "http://localhost:2000" }));
  });

  it("a stream URL together with a video URL shows an error and adds nothing", async () => {
    const { manager, onError, onClose, type } = setup();
    type("Stream URL", "rtsp://h/1");
    type("or a video URL", "https://h/a.mp4");
    fireEvent.click(screen.getByRole("button", { name: "Add source" }));
    await waitFor(() => expect(onError).toHaveBeenCalledWith("use one of: stream URL, go2rtc stream name, or video file/URL"));
    expect(manager.addStream).not.toHaveBeenCalled();
    expect(manager.addFile).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("a stream URL together with a stream name shows the same error", async () => {
    const { manager, onError, type } = setup();
    type("Stream URL", "rtsp://h/1");
    type("Stream name", "fakecam");
    fireEvent.click(screen.getByRole("button", { name: "Add source" }));
    await waitFor(() => expect(onError).toHaveBeenCalledWith("use one of: stream URL, go2rtc stream name, or video file/URL"));
    expect(manager.addRtsp).not.toHaveBeenCalled();
  });
});
