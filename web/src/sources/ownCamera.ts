/**
 * P125: the demo guest's own camera (this device's camera) has a fixed id, so the demo picker can tick and untick
 * it like a clip camera, and the cloud cap can count its frames apart from the clips'. Lives here, not in demo/,
 * so the router never imports demo code.
 */
export const OWN_CAMERA_ID = "demo-own-camera";
