// P125: the demo picker's "Your camera" card. Finding a camera must never prompt (browsers list inputs before
// permission, without labels); only ticking the card asks, through openOwnCamera.

const md = (): MediaDevices | undefined => (typeof navigator === "undefined" ? undefined : navigator.mediaDevices);
const perms = (): Permissions | undefined => (typeof navigator === "undefined" ? undefined : navigator.permissions);

/** Whether this device has a camera. False without the media API (plain http) or when listing fails. */
export async function hasCamera(mediaDevices: MediaDevices | undefined = md()): Promise<boolean> {
  if (!mediaDevices?.enumerateDevices) return false;
  try {
    return (await mediaDevices.enumerateDevices()).some((d) => d.kind === "videoinput");
  } catch {
    return false;
  }
}

/** Asks for the camera (the back one on a phone), returning the stream and its device id for the hub's binding. */
export async function openOwnCamera(mediaDevices: MediaDevices | undefined = md()): Promise<{ stream: MediaStream; deviceId: string }> {
  if (!mediaDevices?.getUserMedia) throw new Error("no camera API");
  let stream: MediaStream;
  try {
    stream = await mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
  } catch (e) {
    // A refusal stands; anything else (no back camera) gets one plainer try.
    if (e instanceof DOMException && e.name === "NotAllowedError") throw e;
    stream = await mediaDevices.getUserMedia({ video: true });
  }
  const deviceId = stream.getVideoTracks()[0]?.getSettings().deviceId ?? "";
  return { stream, deviceId };
}

/** Whether the camera permission is already granted, so a preview can start without a prompt. */
export async function cameraGranted(permissions: Permissions | undefined = perms()): Promise<boolean> {
  try {
    return (await permissions?.query({ name: "camera" as PermissionName }))?.state === "granted";
  } catch {
    return false;
  }
}
