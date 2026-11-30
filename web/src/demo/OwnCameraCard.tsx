// P125: "This device's camera" in the demo picker's showcase. Shown only when the device has a camera; ticking it is
// the one thing that asks for camera permission. Spec: docs/superpowers/specs/2026-11-30-p125-demo-own-camera-design.md.
import { useEffect, useRef, useState } from "react";
import { capLimits } from "../inference/router/cap";
import { probeNano } from "../ui/hub/nanoProbe";
import { cameraGranted, hasCamera, openOwnCamera } from "./ownCamera";

export type OwnState = "off" | "asking" | "on" | "blocked";

export type OwnCameraDeps = {
  /** Tests: the media API (undefined: none), the permission API, and whether Nano runs here. */
  media?: MediaDevices;
  permissions?: Permissions;
  nano?: () => Promise<boolean>;
};

const nanoHere = async () => (await probeNano()).state === "available";

export type OwnCamera = {
  /** The device has a camera (null while finding out). */
  present: boolean | null;
  state: OwnState;
  stream: MediaStream | null;
  /** Whether Nano checks frames here (null while finding out; a failed probe counts as no). */
  onDevice: boolean | null;
  toggle(): void;
  clear(): void;
  /** Stops the preview and returns the device granted this visit (null: keep the binding already saved). */
  finish(): string | null;
};

/**
 * The card's state. `startOn` is whether the household already has the camera (null until the current selection
 * is read): it starts ticked, with a preview only if the permission is already granted, so opening never prompts.
 */
export function useOwnCamera({ media, permissions, nano = nanoHere }: OwnCameraDeps, startOn: boolean | null): OwnCamera {
  const [present, setPresent] = useState<boolean | null>(null);
  const [state, setState] = useState<OwnState>("off");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [onDevice, setOnDevice] = useState<boolean | null>(null);
  const granted = useRef<string | null>(null);
  const live = useRef<MediaStream | null>(null);
  const asking = useRef(0);
  const mediaArg = media ?? (typeof navigator === "undefined" ? undefined : navigator.mediaDevices);

  const stop = () => {
    live.current?.getTracks().forEach((t) => t.stop());
    live.current = null;
    setStream(null);
  };
  /** Opens the camera; "stale" when the guest unticked, cleared or left while the prompt was open. */
  const open = async (): Promise<"ok" | "denied" | "stale"> => {
    const ticket = ++asking.current;
    try {
      const got = await openOwnCamera(mediaArg);
      if (ticket !== asking.current) {
        got.stream.getTracks().forEach((t) => t.stop());
        return "stale";
      }
      live.current = got.stream;
      granted.current = got.deviceId || null;
      setStream(got.stream);
      return "ok";
    } catch {
      return ticket === asking.current ? "denied" : "stale";
    }
  };

  useEffect(() => {
    let on = true;
    void hasCamera(mediaArg).then((p) => on && setPresent(p));
    void nano().then(
      (n) => on && setOnDevice(n),
      () => on && setOnDevice(false),
    );
    return () => {
      on = false;
      asking.current++;
      live.current?.getTracks().forEach((t) => t.stop());
      live.current = null;
    };
    // Once per visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!startOn) return;
    setState("on");
    let on = true;
    void cameraGranted(permissions).then((g) => {
      if (on && g) void open();
    });
    return () => {
      on = false;
    };
    // Once, when the current selection arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startOn]);

  return {
    present,
    state,
    stream,
    onDevice,
    toggle() {
      if (state === "asking") return;
      if (state === "on") {
        asking.current++;
        stop();
        setState("off");
        return;
      }
      setState("asking");
      void open().then((r) => r !== "stale" && setState(r === "ok" ? "on" : "blocked"));
    },
    clear() {
      asking.current++;
      stop();
      setState("off");
    },
    finish() {
      stop();
      return granted.current;
    },
  };
}

export const OWN_STATUS: Partial<Record<OwnState, string>> = {
  asking: "Allow camera access in the browser prompt",
  blocked: "Camera blocked. Allow it from the icon in the address bar, then tap here again.",
};
const STATUS_ID = "demo-own-status";

export function OwnCameraCard({ own }: { own: OwnCamera }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (video.current) video.current.srcObject = own.stream;
  }, [own.stream]);
  const tag = own.onDevice ? "On-device" : `Cloud-checked · ${capLimits().guestOwnFrames} frames a day`;
  const status = OWN_STATUS[own.state];
  return (
    <>
      <button
        type="button"
        className="demo-card demo-card-own"
        data-state={own.state}
        aria-pressed={own.state === "on"}
        aria-describedby={STATUS_ID}
        onClick={own.toggle}
      >
        <span className="demo-card-poster" aria-hidden="true">
          {own.stream ? (
            // The camera itself, live; not decoration, so it keeps running under reduced motion.
            <video ref={video} muted autoPlay playsInline tabIndex={-1} />
          ) : (
            <CameraArt />
          )}
          {/* Over the poster, so asking or blocked never changes the card's height (critique P2). */}
          {status && <span className="demo-card-own-note">{status}</span>}
          <span className="demo-card-check">
          <svg viewBox="0 0 16 16" width={14} height={14} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" focusable={false}>
            <path d="M3.5 8.5l3 3 6-7" />
          </svg>
        </span>
        </span>
        <span className="demo-card-title">This device's camera</span>
        <span className="demo-card-rule">Your room, live. Watched for fire and falls; add your own rule in the hub.</span>
        <span className="demo-card-tag">
          {/* Blank until the Nano probe answers, so a Nano laptop never flashes "Cloud-checked". */}
          {own.onDevice !== null && <span className={own.onDevice ? "tone-device" : "tone-cloud"}>{tag}</span>}
        </span>
      </button>
      {/* Outside the button, so the card's name stays its title and the status is announced as it changes. */}
      <p id={STATUS_ID} className="sr-only" role="status">
        {status ?? ""}
      </p>
    </>
  );
}

/** A camera drawn in lamplight, like the sound cards' waveform: no photo for a camera not yet opened. */
const CameraArt = () => (
  <svg className="demo-card-camera" viewBox="0 0 160 90" preserveAspectRatio="xMidYMid meet" focusable={false} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
    <rect x={44} y={28} width={60} height={40} rx={7} />
    <path d="M104 41l16-9v32l-16-9" />
    <circle cx={74} cy={48} r={10} />
  </svg>
);
