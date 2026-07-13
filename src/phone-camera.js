import { SocketService } from "./services/SocketService.js";
import { WebRTCService } from "./services/WebRTCService.js";
import { sleep } from "./utils/dom.js";

const runtimeConfig = window.PHOTOBOOTH_RUNTIME_CONFIG ?? {};
const userConfig = window.PHOTOBOOTH_CONFIG ?? {};
window.PHOTOBOOTH_CONFIG = {
  realtime: {
    signalingUrl: userConfig.realtime?.signalingUrl ?? runtimeConfig.realtime?.signalingUrl ?? "",
  },
  webrtc: {
    stunUrls: userConfig.webrtc?.stunUrls ?? runtimeConfig.webrtc?.stunUrls ?? ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"],
    turnUrls: userConfig.webrtc?.turnUrls ?? runtimeConfig.webrtc?.turnUrls ?? [],
    turnUsername: userConfig.webrtc?.turnUsername ?? runtimeConfig.webrtc?.turnUsername ?? "",
    turnCredential: userConfig.webrtc?.turnCredential ?? runtimeConfig.webrtc?.turnCredential ?? "",
  },
};

const routeSessionCode = window.PHOTOBOOTH_ROUTE?.sessionCode;
const pathSessionCode = window.location.pathname.match(/\/camera\/([^/]+)/)?.[1];
const sessionCode = (routeSessionCode || pathSessionCode || "").toUpperCase();
const cameraToken = new URLSearchParams(window.location.search).get("token") || "";

class PhoneCameraPage {
  constructor(root) {
    this.root = root;
    this.socket = new SocketService();
    this.webRTC = null;
    this.stream = null;
    this.devices = [];
    this.facingMode = "environment";
    this.wakeLock = null;
    this.supportedControls = {};
  }

  async start() {
    this.render();
    this.bindUi();
    this.bindSocket();
    window.addEventListener("beforeunload", (event) => {
      if (this.stream) {
        event.preventDefault();
        event.returnValue = "";
      }
    });

    if (!sessionCode || !cameraToken) {
      this.setStatus("Connection error", "This camera link is missing its session code or authorization token.");
      return;
    }

    await this.startCamera();
    await this.requestWakeLock();
    this.socket.joinSession({
      role: "camera",
      sessionCode,
      cameraToken,
      deviceName: this.deviceName,
    });
  }

  render() {
    this.root.innerHTML = `
      <section class="relative min-h-screen overflow-hidden bg-slate-950">
        <video id="phonePreview" class="h-screen w-screen object-cover" autoplay playsinline muted></video>
        <div id="mirrorOverlay" class="pointer-events-none absolute inset-0 hidden"></div>
        <div id="phoneCountdown" class="absolute inset-0 hidden place-items-center bg-slate-950/50 text-center">
          <div>
            <div id="phoneCountdownNumber" class="font-display text-8xl font-bold"></div>
            <div id="phoneCountdownText" class="mt-2 text-lg font-semibold uppercase tracking-[0.24em] text-white/80"></div>
          </div>
        </div>
        <div id="captureFlash" class="pointer-events-none absolute inset-0 hidden bg-white"></div>

        <div class="absolute inset-x-0 top-0 bg-gradient-to-b from-slate-950/80 to-transparent p-4 pt-[max(1rem,env(safe-area-inset-top))]">
          <div class="flex items-center justify-between gap-3">
            <div>
              <p class="text-xs font-bold uppercase tracking-[0.22em] text-white/70">Phone Camera</p>
              <h1 class="mt-1 text-lg font-bold">Session <span id="sessionCodeLabel">${sessionCode || "Missing"}</span></h1>
            </div>
            <span id="connectionPill" class="rounded-md bg-amber-400 px-3 py-2 text-xs font-bold text-slate-950">Connecting</span>
          </div>
          <p id="statusText" class="mt-3 rounded-md bg-slate-950/55 px-3 py-2 text-sm text-white/90">Requesting camera permission...</p>
        </div>

        <div class="absolute inset-x-0 bottom-0 space-y-3 bg-gradient-to-t from-slate-950 via-slate-950/80 to-transparent p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div id="controlGrid" class="grid grid-cols-4 gap-2">
            <button id="switchCamera" type="button" class="rounded-md bg-white/90 px-3 py-3 text-sm font-bold text-slate-950">Switch</button>
            <button id="fullscreenButton" type="button" class="rounded-md bg-white/90 px-3 py-3 text-sm font-bold text-slate-950">Full</button>
            <button id="mirrorButton" type="button" class="rounded-md bg-white/90 px-3 py-3 text-sm font-bold text-slate-950">Mirror</button>
            <button id="reconnectButton" type="button" class="rounded-md bg-white/90 px-3 py-3 text-sm font-bold text-slate-950">Reconnect</button>
          </div>
          <div id="advancedControls" class="space-y-2 rounded-lg bg-slate-950/65 p-3 text-sm"></div>
        </div>
      </section>
    `;
  }

  bindUi() {
    this.preview = document.querySelector("#phonePreview");
    this.statusText = document.querySelector("#statusText");
    this.connectionPill = document.querySelector("#connectionPill");

    document.querySelector("#switchCamera").addEventListener("click", () => this.switchCamera());
    document.querySelector("#fullscreenButton").addEventListener("click", () => document.documentElement.requestFullscreen?.());
    document.querySelector("#mirrorButton").addEventListener("click", () => this.toggleMirror());
    document.querySelector("#reconnectButton").addEventListener("click", () => this.reconnect());
    this.preview.addEventListener("click", (event) => this.focusAtPoint(event));
  }

  bindSocket() {
    this.socket.on("camera-authorized", () => this.setStatus("Connected", "Waiting for the booth preview to start.", "bg-emerald-400"));
    this.socket.on("booth-ready", async () => {
      await this.ensureWebRTC();
      await this.webRTC.startCaller();
    });
    this.socket.on("start-countdown", (payload) => this.showCountdown(payload));
    this.socket.on("capture-photo", (payload) => this.capturePhoto(payload));
    this.socket.on("booth-disconnected", () => this.setStatus("Booth disconnected", "Keep this page open. Reconnection will start automatically.", "bg-amber-400"));
    this.socket.on("session-ended", () => {
      this.setStatus("Session ended", "The booth closed this camera session.", "bg-slate-200");
      this.stopCamera();
    });
    this.socket.on("connection-error", ({ message }) => this.setStatus("Connection error", message, "bg-rose-400"));
    this.socket.on("status", ({ status }) => {
      if (status === "reconnecting") this.setStatus("Reconnecting", "Trying to restore the booth connection.", "bg-amber-400");
    });
  }

  async startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.setStatus("Unsupported browser", "Open this page in current Chrome, Edge, or Safari.", "bg-rose-400");
      return;
    }

    try {
      const constraints = this.cameraConstraints();
      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.preview.srcObject = this.stream;
      this.webRTC?.setStream(this.stream);
      await this.loadDevices();
      this.updateCapabilities();
      this.setStatus("Camera ready", "Live preview is active.", "bg-emerald-400");
    } catch (error) {
      this.setStatus("Camera permission needed", error.message, "bg-rose-400");
    }
  }

  cameraConstraints() {
    return {
      audio: false,
      video: {
        facingMode: { ideal: this.facingMode },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30, max: 30 },
      },
    };
  }

  async loadDevices() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    this.devices = devices.filter((device) => device.kind === "videoinput");
  }

  async switchCamera() {
    this.facingMode = this.facingMode === "environment" ? "user" : "environment";
    this.stopCamera();
    await this.startCamera();
  }

  async reconnect() {
    await this.ensureWebRTC(true);
    this.socket.joinSession({
      role: "camera",
      sessionCode,
      cameraToken,
      deviceName: this.deviceName,
    });
  }

  async ensureWebRTC(reset = false) {
    if (reset) {
      this.webRTC?.close();
      this.webRTC = null;
    }
    if (this.webRTC) return;

    this.webRTC = new WebRTCService({ socket: this.socket, role: "camera", stream: this.stream });
    this.webRTC.on("connection-state", ({ state }) => {
      if (state === "connected") this.setStatus("Streaming", "The booth is receiving this phone camera.", "bg-emerald-400");
      if (state === "failed" || state === "disconnected") this.setStatus("Reconnecting", "The video stream was interrupted.", "bg-amber-400");
    });
  }

  async showCountdown({ duration = 3000, startedAt = Date.now() }) {
    const overlay = document.querySelector("#phoneCountdown");
    const number = document.querySelector("#phoneCountdownNumber");
    const text = document.querySelector("#phoneCountdownText");
    overlay.classList.remove("hidden");
    overlay.classList.add("grid");

    const endAt = startedAt + duration;
    while (Date.now() < endAt) {
      const remaining = Math.max(1, Math.ceil((endAt - Date.now()) / 1000));
      number.textContent = remaining;
      text.textContent = "Get ready";
      await sleep(100);
    }

    number.textContent = "Smile";
    text.textContent = "Capturing";
    await sleep(350);
    overlay.classList.add("hidden");
    overlay.classList.remove("grid");
  }

  async capturePhoto({ requestId, quality = "high", duration = 3000, startedAt = Date.now() }) {
    try {
      this.setStatus("Capturing", "Hold still while the final photo is saved.", "bg-amber-400");
      await sleep(Math.max(0, startedAt + duration - Date.now()) + 150);

      const blob = await this.captureBlob(quality);
      this.flash();
      this.socket.send("photo-upload-progress", { requestId, progress: 50 });
      const dataUrl = await blobToDataUrl(blob);
      this.socket.send("photo-upload-progress", { requestId, progress: 100 });
      this.socket.send("photo-received", {
        requestId,
        dataUrl,
        mimeType: blob.type,
        size: blob.size,
        capturedAt: Date.now(),
        cameraFacing: this.facingMode,
      });
      this.setStatus("Photo sent", "The booth received the high-quality capture.", "bg-emerald-400");
    } catch (error) {
      this.socket.send("capture-error", { requestId, message: error.message });
      this.setStatus("Capture failed", error.message, "bg-rose-400");
    }
  }

  async captureBlob(quality) {
    const track = this.stream?.getVideoTracks()[0];
    if (!track) throw new Error("Camera stream is not available.");
    const settings = qualitySettings(quality);

    if ("ImageCapture" in window) {
      try {
        const imageCapture = new ImageCapture(track);
        const photoBlob = await imageCapture.takePhoto();
        if (photoBlob?.size && photoBlob.size < settings.maxBytes && ["image/jpeg", "image/webp"].includes(photoBlob.type)) {
          return photoBlob;
        }
      } catch {
        // Canvas capture is the reliable browser fallback.
      }
    }

    const canvas = document.createElement("canvas");
    const sourceWidth = this.preview.videoWidth || settings.width;
    const sourceHeight = this.preview.videoHeight || settings.height;
    const scale = Math.min(1, settings.width / sourceWidth, settings.height / sourceHeight);
    canvas.width = Math.max(1, Math.round(sourceWidth * scale));
    canvas.height = Math.max(1, Math.round(sourceHeight * scale));
    const context = canvas.getContext("2d", { alpha: false });
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(this.preview, 0, 0, canvas.width, canvas.height);
    return canvasToBlob(canvas, "image/jpeg", settings.quality);
  }

  updateCapabilities() {
    const track = this.stream?.getVideoTracks()[0];
    const capabilities = track?.getCapabilities?.() ?? {};
    const advanced = document.querySelector("#advancedControls");
    advanced.innerHTML = "";
    this.supportedControls = capabilities;

    this.addRangeControl(advanced, "zoom", "Zoom", capabilities.zoom);
    this.addRangeControl(advanced, "exposureCompensation", "Exposure", capabilities.exposureCompensation);

    if (capabilities.torch) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "w-full rounded-md bg-white/90 px-3 py-2 font-bold text-slate-950";
      button.textContent = "Torch";
      button.addEventListener("click", async () => {
        const enabled = button.dataset.enabled !== "true";
        await track.applyConstraints({ advanced: [{ torch: enabled }] });
        button.dataset.enabled = String(enabled);
      });
      advanced.appendChild(button);
    }

    if (!advanced.children.length) {
      advanced.innerHTML = '<p class="text-white/70">Advanced camera controls are not exposed by this browser.</p>';
    }
  }

  addRangeControl(container, property, label, capability) {
    if (!capability) return;
    const track = this.stream.getVideoTracks()[0];
    const wrapper = document.createElement("label");
    wrapper.className = "grid grid-cols-[76px_1fr] items-center gap-3";
    wrapper.innerHTML = `
      <span class="font-semibold text-white/85">${label}</span>
      <input type="range" min="${capability.min}" max="${capability.max}" step="${capability.step || 0.1}" value="${capability.min}" class="w-full" />
    `;
    wrapper.querySelector("input").addEventListener("input", async (event) => {
      await track.applyConstraints({ advanced: [{ [property]: Number(event.target.value) }] });
    });
    container.appendChild(wrapper);
  }

  async focusAtPoint(event) {
    const track = this.stream?.getVideoTracks()[0];
    const capabilities = track?.getCapabilities?.() ?? {};
    if (!capabilities.focusMode?.includes("single-shot")) return;

    try {
      await track.applyConstraints({ advanced: [{ focusMode: "single-shot" }] });
    } catch {
      this.setStatus("Focus unavailable", "Tap-to-focus is not supported by this browser/device.", "bg-amber-400");
    }
  }

  toggleMirror() {
    this.preview.classList.toggle("-scale-x-100");
  }

  flash() {
    const flash = document.querySelector("#captureFlash");
    flash.classList.remove("hidden");
    window.setTimeout(() => flash.classList.add("hidden"), 120);
  }

  async requestWakeLock() {
    if (!("wakeLock" in navigator)) return;
    try {
      this.wakeLock = await navigator.wakeLock.request("screen");
      document.addEventListener("visibilitychange", async () => {
        if (document.visibilityState === "visible" && this.wakeLock?.released) {
          this.wakeLock = await navigator.wakeLock.request("screen");
        }
      });
    } catch {
      // Wake lock is optional; camera operation can continue without it.
    }
  }

  stopCamera() {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }

  setStatus(label, message, pillClass = "bg-amber-400") {
    this.connectionPill.textContent = label;
    this.connectionPill.className = `rounded-md px-3 py-2 text-xs font-bold text-slate-950 ${pillClass}`;
    this.statusText.textContent = message || label;
  }

  get deviceName() {
    const platform = navigator.userAgentData?.platform || navigator.platform || "Phone";
    return `${platform} camera`;
  }
}

const qualitySettings = (quality) => ({
  standard: { width: 1600, height: 1200, quality: 0.84, maxBytes: 5 * 1024 * 1024 },
  high: { width: 2400, height: 1800, quality: 0.9, maxBytes: 8 * 1024 * 1024 },
  maximum: { width: 3200, height: 2400, quality: 0.94, maxBytes: 11 * 1024 * 1024 },
}[quality] ?? { width: 2400, height: 1800, quality: 0.9, maxBytes: 8 * 1024 * 1024 });

const canvasToBlob = (canvas, type, quality) =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode the captured photo."));
    }, type, quality);
  });

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => resolve(event.target.result);
    reader.onerror = () => reject(new Error("Could not read the captured photo."));
    reader.readAsDataURL(blob);
  });

new PhoneCameraPage(document.querySelector("#phoneCameraApp")).start();
