import { createSignalingService } from "./SignalingService.js";
import { WebRTCService } from "./WebRTCService.js";

export const REMOTE_CAMERA_STATES = {
  idle: "Waiting for camera",
  pairing: "Preparing camera link",
  connected: "Camera connected",
  disconnected: "Camera disconnected",
  reconnecting: "Reconnecting",
  ready: "Ready to capture",
  capturing: "Capturing",
  uploading: "Uploading photo",
  received: "Photo received",
  error: "Connection error",
};

export class RemoteCameraService extends EventTarget {
  constructor({ qrService }) {
    super();
    this.qrService = qrService;
    this.socket = createSignalingService();
    this.webRTC = null;
    this.session = null;
    this.pendingCapture = null;
    this.previewTargets = new Set();
    this.photoTransfers = new Map();
    this.state = "idle";
    this.deviceName = "";
    this.bindSocket();
  }

  bindSocket() {
    this.socket.on("session-created", async (session) => {
      this.session = session;
      this.ensureReceiver();
      try {
        await this.socket.joinSession({ role: "booth", sessionCode: session.sessionCode, cameraToken: session.cameraToken });
      } catch (error) {
        if (this.session === session) this.setState("error", error.message);
      }
    });

    this.socket.on("session-joined", ({ sessionCode }) => {
      if (sessionCode !== this.session?.sessionCode) return;
      this.setState("idle");
      this.dispatch("session", this.getSessionDetails());
    });

    this.socket.on("camera-connected", ({ deviceName }) => {
      this.deviceName = deviceName || "Phone camera";
      if (this.state !== "ready") this.setState("connected", "The phone joined. Waiting for live video.");
      this.ensureReceiver();
      this.dispatch("camera-connected", { deviceName: this.deviceName });
    });

    this.socket.on("booth-ready", () => this.ensureReceiver());
    this.socket.on("camera-disconnected", () => {
      this.failCapture(this.pendingCapture?.requestId, "The phone camera disconnected. Reconnect and press Start Auto Capture to finish the remaining photos.");
      this.resetReceiver();
      this.ensureReceiver();
      this.setState("disconnected", "Open the same link on the phone and start the camera again.");
    });
    this.socket.on("session-expired", () => this.setState("error", "Session expired. Create a new phone camera session."));
    this.socket.on("connection-error", ({ message }) => this.setState("error", message));
    this.socket.on("status", ({ status }) => {
      if (status === "reconnecting") this.setState("reconnecting");
      if (status === "disconnected") this.setState("disconnected");
    });

    this.socket.on("photo-upload-progress", (payload) => {
      if (this.pendingCapture?.requestId !== payload.requestId) return;
      this.setState("uploading");
      this.dispatch("photo-upload-progress", payload);
    });

    this.socket.on("photo-received", (payload) => {
      if (payload.dataUrl) this.completeCapture(payload);
    });

    this.socket.on("capture-error", ({ requestId, message }) => {
      this.failCapture(requestId, message || "Remote capture failed.");
    });
  }

  async createSession() {
    if (this.state === "pairing") return;
    this.setState("pairing");
    try {
      await this.socket.createSession();
    } catch (error) {
      this.setState("error", error.message);
    }
  }

  regenerateSession() {
    this.endSession();
    this.createSession();
  }

  addPreviewTarget(video) {
    if (!video) return;
    this.previewTargets.add(video);
    if (this.webRTC?.remoteStream) {
      video.srcObject = this.webRTC.remoteStream;
      video.play?.().catch(() => {});
    }
  }

  ensureReceiver() {
    if (this.webRTC) return;
    this.webRTC = new WebRTCService({ socket: this.socket, role: "booth" });
    this.webRTC.on("remote-stream", ({ stream }) => {
      this.previewTargets.forEach((video) => {
        video.srcObject = stream;
        video.play?.().catch(() => {});
      });
    });
    this.webRTC.on("connection-state", ({ state }) => {
      if (state === "failed" || state === "disconnected") {
        this.setState("disconnected", "Try Reconnect on the phone. If it keeps dropping, move both devices to the same Wi-Fi.");
      }
      if (state === "connected") this.setState("ready");
    });
    this.webRTC.on("connection-error", ({ message }) => this.setState("error", message));
    this.webRTC.on("data-message", ({ message }) => this.handlePhotoTransferMessage(message));
  }

  handlePhotoTransferMessage(message) {
    if (!message?.type || message.requestId !== this.pendingCapture?.requestId) return;

    if (message.type === "photo-meta") {
      this.photoTransfers.set(message.requestId, {
        chunks: Array(message.totalChunks).fill(""),
        received: 0,
        totalChunks: message.totalChunks,
        mimeType: message.mimeType,
        size: message.size,
      });
      this.setState("uploading");
      return;
    }

    if (message.type === "photo-chunk") {
      const transfer = this.photoTransfers.get(message.requestId);
      if (!transfer || !Number.isInteger(message.index) || message.index < 0 || message.index >= transfer.totalChunks || transfer.chunks[message.index]) return;
      transfer.chunks[message.index] = message.chunk;
      transfer.received += 1;
      this.dispatch("photo-upload-progress", {
        requestId: message.requestId,
        progress: Math.round((transfer.received / transfer.totalChunks) * 100),
      });
      return;
    }

    if (message.type === "photo-complete") {
      const transfer = this.photoTransfers.get(message.requestId);
      if (!transfer || transfer.received !== transfer.totalChunks) {
        const error = "Photo transfer was incomplete. Press Start Auto Capture to retry the remaining photos.";
        this.socket.send("capture-error", { requestId: message.requestId, message: error });
        this.failCapture(message.requestId, error);
        return;
      }
      const dataUrl = transfer.chunks.join("");
      this.socket.send("photo-received", { requestId: message.requestId, mimeType: transfer.mimeType, size: transfer.size });
      this.completeCapture({ requestId: message.requestId, dataUrl, mimeType: transfer.mimeType, size: transfer.size });
    }
  }

  takePendingCapture(requestId) {
    const capture = this.pendingCapture;
    if (!capture || capture.requestId !== requestId) return null;
    this.pendingCapture = null;
    window.clearTimeout(capture.timeout);
    this.photoTransfers.delete(requestId);
    return capture;
  }

  completeCapture(photo) {
    const capture = this.takePendingCapture(photo.requestId);
    if (!capture) return;
    this.setState("received");
    this.dispatch("photo-received", photo);
    capture.resolve(photo.dataUrl);
  }

  failCapture(requestId, message) {
    const capture = this.takePendingCapture(requestId);
    if (!capture) return;
    this.setState("error", message);
    capture.reject(new Error(message));
  }

  async renderQr(container) {
    if (!this.session) return;
    await this.qrService.render(container, this.cameraUrl);
  }

  async capture({ duration = 3000, quality = "high" } = {}) {
    if (!this.session) throw new Error("Create a phone camera session first.");
    if (this.pendingCapture) throw new Error("A phone photo is already in progress.");
    const requestId = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
    const startedAt = Date.now();
    this.setState("capturing");

    return new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        if (this.pendingCapture?.requestId === requestId) {
          const message = "The phone did not return a photo in time. Press Start Auto Capture to retry the remaining photos.";
          this.socket.send("capture-error", { requestId, message });
          this.failCapture(requestId, message);
        }
      }, duration + 25_000);

      this.pendingCapture = { requestId, resolve, reject, timeout };
      this.socket.send("start-countdown", { requestId, duration, startedAt });
      this.socket.send("capture-photo", { requestId, duration, quality, startedAt });
    });
  }

  endSession() {
    if (this.session) this.socket.send("end-session");
    this.failCapture(this.pendingCapture?.requestId, "The phone camera session ended.");
    this.resetReceiver();
    this.session = null;
    this.deviceName = "";
    this.dispatch("session", null);
    this.setState("idle");
  }

  resetReceiver() {
    this.webRTC?.close();
    this.webRTC = null;
    this.previewTargets.forEach((video) => { video.srcObject = null; });
  }

  get cameraUrl() {
    if (!this.session) return "";
    const base = window.PHOTOBOOTH_CONFIG?.app?.publicBaseUrl || window.location.origin;
    const url = new URL(`/camera/${this.session.sessionCode}`, base);
    url.searchParams.set("token", this.session.cameraToken);
    return url.toString();
  }

  get boothUrl() {
    if (!this.session) return "";
    return `${window.location.origin}/booth/${this.session.sessionCode}`;
  }

  getSessionDetails() {
    return {
      ...this.session,
      cameraUrl: this.cameraUrl,
      boothUrl: this.boothUrl,
    };
  }

  setState(state, message = "") {
    this.state = state;
    this.dispatch("state-change", {
      state,
      label: REMOTE_CAMERA_STATES[state] ?? state,
      message,
      deviceName: this.deviceName,
    });
  }

  on(type, listener) {
    this.addEventListener(type, (event) => listener(event.detail));
  }

  dispatch(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}
