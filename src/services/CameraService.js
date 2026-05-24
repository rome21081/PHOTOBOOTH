import { showMessage } from "../utils/dom.js";

export class CameraService {
  constructor(state) {
    this.state = state;
    this.previewTargets = new Set();
    this.initialized = false;
  }

  addPreviewTarget(videoElement) {
    if (videoElement) this.previewTargets.add(videoElement);
    if (this.state.stream && videoElement) videoElement.srcObject = this.state.stream;
  }

  async initialize(messageContainer) {
    if (!navigator.mediaDevices?.getUserMedia) {
      showMessage(messageContainer, "error", "Camera unavailable", "Use a modern browser with camera support.");
      return false;
    }

    try {
      await this.enumerateDevices();
      await this.startPreferredCamera();
      await this.enumerateDevices();
      this.initialized = true;
      return true;
    } catch (error) {
      showMessage(messageContainer, "error", "Camera error", error.message);
      return false;
    }
  }

  async enumerateDevices() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    this.state.availableDevices = devices.filter((device) => device.kind === "videoinput");

    return this.state.availableDevices;
  }

  async refreshDevices() {
    await this.enumerateDevices();
    return this.state.availableDevices;
  }

  async startPreferredCamera() {
    try {
      return await this.start({
        deviceId: this.state.currentDeviceId,
        facingMode: this.state.currentFacingMode,
      });
    } catch (primaryError) {
      const fallback = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
      this.applyStream(fallback);
      return fallback;
    }
  }

  async start({ deviceId = null, facingMode = null } = {}) {
    this.stop();

    const constraints = {
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30, max: 30 },
      },
      audio: false,
    };

    if (deviceId) {
      constraints.video.deviceId = { exact: deviceId };
    } else if (facingMode) {
      constraints.video.facingMode = { ideal: facingMode ?? this.state.currentFacingMode };
    }

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.applyStream(stream, deviceId, facingMode);
    return stream;
  }

  applyStream(stream, deviceId = null, facingMode = null) {
    const [track] = stream.getVideoTracks();
    const settings = track?.getSettings?.() ?? {};

    this.state.stream = stream;
    this.state.currentDeviceId = settings.deviceId ?? deviceId;
    this.state.currentFacingMode = settings.facingMode ?? facingMode ?? this.state.currentFacingMode;

    this.previewTargets.forEach((video) => {
      video.srcObject = stream;
    });
  }

  async switchDevice(deviceId) {
    await this.start({ deviceId });
  }

  async switchFacingMode(facingMode) {
    this.state.currentFacingMode = facingMode;
    try {
      await this.start({ facingMode });
    } catch (error) {
      await this.startPreferredCamera();
    }
  }

  stop() {
    if (!this.state.stream) return;

    this.state.stream.getTracks().forEach((track) => track.stop());
    this.state.stream = null;
  }
}
