import { createSignalingService } from "./SignalingService.js";
import { WebRTCService } from "./WebRTCService.js";

export const REMOTE_CAMERA_STATES = {
  idle: "Waiting for camera",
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
      this.socket.joinSession({ role: "booth", sessionCode: session.sessionCode, cameraToken: session.cameraToken });
      this.setState("idle");
      this.dispatch("session", this.getSessionDetails());
    });

    this.socket.on("camera-connected", ({ deviceName }) => {
      this.deviceName = deviceName || "Phone camera";
      this.setState("connected");
      this.ensureReceiver();
      this.dispatch("camera-connected", { deviceName: this.deviceName });
    });

    this.socket.on("booth-ready", () => this.ensureReceiver());
    this.socket.on("camera-disconnected", () => this.setState("disconnected"));
    this.socket.on("session-expired", () => this.setState("error", "Session expired. Create a new phone camera session."));
    this.socket.on("connection-error", ({ message }) => this.setState("error", message));
    this.socket.on("status", ({ status }) => {
      if (status === "reconnecting") this.setState("reconnecting");
      if (status === "disconnected") this.setState("disconnected");
    });

    this.socket.on("photo-upload-progress", (payload) => {
      this.setState("uploading");
      this.dispatch("photo-upload-progress", payload);
    });

    this.socket.on("photo-received", (payload) => {
      this.setState("received");
      if (payload.dataUrl && this.pendingCapture?.requestId === payload.requestId) {
        this.pendingCapture.resolve(payload.dataUrl);
        this.pendingCapture = null;
      }
      this.dispatch("photo-received", payload);
    });

    this.socket.on("capture-error", ({ message }) => {
      this.setState("error", message);
      this.pendingCapture?.reject(new Error(message || "Remote capture failed."));
      this.pendingCapture = null;
    });
  }

  createSession() {
    this.socket.createSession();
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
      this.setState("ready");
    });
    this.webRTC.on("connection-state", ({ state }) => {
      if (state === "failed" || state === "disconnected") this.setState("reconnecting");
      if (state === "connected") this.setState("ready");
    });
    this.webRTC.on("data-message", ({ message }) => this.handlePhotoTransferMessage(message));
  }

  handlePhotoTransferMessage(message) {
    if (!message?.type || !message.requestId) return;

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
      if (!transfer || transfer.chunks[message.index]) return;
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
        this.socket.send("capture-error", { requestId: message.requestId, message: "Photo transfer was incomplete." });
        return;
      }
      const dataUrl = transfer.chunks.join("");
      this.photoTransfers.delete(message.requestId);
      this.socket.send("photo-received", { requestId: message.requestId, mimeType: transfer.mimeType, size: transfer.size });
      this.setState("received");
      if (this.pendingCapture?.requestId === message.requestId) {
        this.pendingCapture.resolve(dataUrl);
        this.pendingCapture = null;
      }
      this.dispatch("photo-received", { requestId: message.requestId, dataUrl, mimeType: transfer.mimeType, size: transfer.size });
    }
  }

  async renderQr(container) {
    if (!this.session) return;
    await this.qrService.render(container, this.cameraUrl);
  }

  async capture({ duration = 3000, quality = "high" } = {}) {
    if (!this.session) throw new Error("Create a phone camera session first.");
    const requestId = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
    const startedAt = Date.now();
    this.setState("capturing");
    this.socket.send("start-countdown", { requestId, duration, startedAt });

    return new Promise((resolve, reject) => {
      this.pendingCapture = { requestId, resolve, reject };
      window.setTimeout(() => {
        if (this.pendingCapture?.requestId === requestId) {
          this.pendingCapture = null;
          this.setState("error", "The phone did not return a photo in time.");
          reject(new Error("The phone did not return a photo in time."));
        }
      }, duration + 25_000);

      this.socket.send("capture-photo", { requestId, duration, quality, startedAt });
    });
  }

  endSession() {
    if (this.session) this.socket.send("end-session");
    this.webRTC?.close();
    this.webRTC = null;
    this.session = null;
    this.setState("idle");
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
