import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AddSourcePanel } from "./AddSourcePanel";
import type { HubSourceManager } from "./useHubSources";

type Kind = "This laptop's camera" | "A phone" | "A video" | "A network camera";

function setup(kind: Kind | null = "A network camera", canPairPhone = true) {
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
  const scan = vi.fn(async () => ({ cameras: [{ deviceId: "c1", label: "Front camera" }], mics: [{ deviceId: "m1", label: "Built-in mic" }] }));
  render(
    <AddSourcePanel manager={manager} scan={scan} hid="h1" canPairPhone={canPairPhone} onAdded={onAdded} onError={onError} onClose={onClose} />,
  );
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  if (kind) {
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${kind}`) }));
    type("Name", "Porch cam");
    type("Room", "Porch");
  }
  return { manager, onAdded, onClose, onError, type, scan };
}

describe("AddSourcePanel: pick the kind first (P78)", () => {
  it("asks what you are adding, with four kinds and their hints", () => {
    setup(null);
    expect(screen.getByRole("heading", { name: "What are you adding?" })).toBeInTheDocument();
    for (const [name, hint] of [
      ["This laptop's camera", "Camera and mic on this laptop"],
      ["A phone", "Scan a code with the phone"],
      ["A video", "A file or a link, played as a camera"],
      ["A network camera", "An IP camera's stream (RTSP, RTMP or HLS)"],
    ])
      expect(screen.getByRole("button", { name: new RegExp(`^${name}`) })).toHaveTextContent(hint);
    expect(screen.queryByLabelText("Name")).toBeNull();
  });

  it("a guest can't pick A phone, and is told why", () => {
    setup(null, false);
    expect(screen.getByRole("button", { name: /^A phone/ })).toBeDisabled();
    expect(screen.getByText("Sign in with Google to pair a phone.")).toBeInTheDocument();
  });

  it("A video shows Name, Room, a file button and a link, and nothing about streams", () => {
    setup("A video");
    expect(screen.getByLabelText("A video file")).toBeInTheDocument();
    expect(screen.getByLabelText("or a link")).toBeInTheDocument();
    expect(screen.queryByLabelText("Relay address")).toBeNull();
    expect(screen.queryByLabelText("Stream URL")).toBeNull();
  });

  it("A video link is added as a looping file source", async () => {
    const { manager, onClose, type } = setup("A video");
    type("or a link", "https://h/a.mp4");
    fireEvent.click(screen.getByRole("button", { name: "Add camera" }));
    await waitFor(() => expect(manager.addFile).toHaveBeenCalledWith({ name: "Porch cam", room: "Porch", file: undefined, url: "https://h/a.mp4" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("This laptop's camera lists devices on entry, without a Scan click", async () => {
    const { scan, manager } = setup("This laptop's camera");
    expect(scan).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Scan devices" })).toBeNull();
    await waitFor(() => expect(screen.getByRole("option", { name: "Front camera" })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("Camera"), { target: { value: "c1" } });
    fireEvent.click(screen.getByRole("button", { name: "Add camera" }));
    await waitFor(() => expect(manager.addLocal).toHaveBeenCalledWith({ name: "Porch cam", room: "Porch", videoDeviceId: "c1", audioDeviceId: undefined }));
  });

  it("Back returns to the kinds; Cancel closes", () => {
    const { onClose } = setup("A video");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { name: "What are you adding?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("AddSourcePanel: a stream", () => {
  it("offers a stream URL, a go2rtc address, a stream name and a ticked audio box", () => {
    setup();
    expect(screen.getByLabelText("Stream URL")).toBeInTheDocument();
    expect(screen.getByLabelText("Relay address")).toHaveProperty("value", "http://localhost:1984");
    expect(screen.getByLabelText("Relay stream name")).toHaveProperty("placeholder", "fakecam…");
    expect(screen.getByLabelText("Has audio")).toHaveProperty("checked", true);
  });

  it("adds an RTSP camera when a stream name is given", async () => {
    const { manager, onAdded, onClose, type } = setup();
    type("Relay stream name", "fakecam");
    fireEvent.click(screen.getByLabelText("Has audio"));
    fireEvent.click(screen.getByRole("button", { name: "Add camera" }));
    await waitFor(() =>
      expect(manager.addRtsp).toHaveBeenCalledWith({ name: "Porch cam", room: "Porch", go2rtcUrl: "http://localhost:1984", stream: "fakecam", audio: false }),
    );
    expect(onAdded).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("a pasted stream URL calls addStream with name, room, url, audio and the default go2rtc address", async () => {
    const { manager, type } = setup();
    type("Stream URL", "rtsp://h/1");
    fireEvent.click(screen.getByRole("button", { name: "Add camera" }));
    await waitFor(() =>
      expect(manager.addStream).toHaveBeenCalledWith({ name: "Porch cam", room: "Porch", url: "rtsp://h/1", audio: true, go2rtcUrl: "http://localhost:1984" }),
    );
  });

  it("the go2rtc address can be changed", async () => {
    const { manager, type } = setup();
    type("Stream URL", "rtsp://h/1");
    type("Relay address", "http://localhost:2000");
    fireEvent.click(screen.getByRole("button", { name: "Add camera" }));
    await waitFor(() => expect(manager.addStream).toHaveBeenCalledWith(expect.objectContaining({ go2rtcUrl: "http://localhost:2000" })));
  });

  it("a stream URL together with a stream name shows an error and adds nothing", async () => {
    const { manager, onError, type } = setup();
    type("Stream URL", "rtsp://h/1");
    type("Relay stream name", "fakecam");
    fireEvent.click(screen.getByRole("button", { name: "Add camera" }));
    await waitFor(() => expect(onError).toHaveBeenCalledWith("Couldn't add the camera: enter a stream URL or a relay stream name, not both."));
    expect(manager.addRtsp).not.toHaveBeenCalled();
    expect(manager.addStream).not.toHaveBeenCalled();
  });

  it("neither a URL nor a stream name says what's missing", async () => {
    const { manager, onError } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Add camera" }));
    await waitFor(() => expect(onError).toHaveBeenCalledWith("Couldn't add the camera: enter a stream URL."));
    expect(manager.addLocal).not.toHaveBeenCalled();
  });
});
