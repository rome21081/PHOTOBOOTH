import { createElement, sleep } from "../utils/dom.js";

const MAX_CAPTURE_WIDTH = 1600;
const MAX_CAPTURE_HEIGHT = 1200;
const CAPTURE_QUALITY = 0.86;
const AUTO_CAPTURE_PAUSE = 150;

export class CaptureController {
  constructor(state, { onComplete, getRemoteCapture = null }) {
    this.state = state;
    this.onComplete = onComplete;
    this.getRemoteCapture = getRemoteCapture;
    this.bound = false;
    this.thumbnailElements = [];
  }

  mount({ captureButton, autoButton, timerSelect, thumbnailsContainer, statusElement, video, overlay, number }) {
    this.captureButton = captureButton;
    this.autoButton = autoButton;
    this.timerSelect = timerSelect;
    this.thumbnailsContainer = thumbnailsContainer;
    this.statusElement = statusElement;
    this.video = video;
    this.overlay = overlay;
    this.number = number;

    this.renderThumbnails();

    if (this.bound) return;
    this.bound = true;

    this.captureButton.addEventListener("click", () => this.captureWithCountdown());
    this.autoButton.addEventListener("click", () => this.startAutoCapture(Number(this.timerSelect.value)));
  }

  renderThumbnails() {
    this.thumbnailElements = [];
    this.thumbnailsContainer.innerHTML = "";

    const fragment = document.createDocumentFragment();

    for (let index = 0; index < this.state.maxPhotos; index += 1) {
      const wrapper = createElement(
        "div",
        "relative h-24 w-32 overflow-hidden rounded-md border bg-slate-100 shadow-sm transition",
        { "data-index": index },
      );

      wrapper.innerHTML = `
        <span class="absolute left-2 top-2 z-10 grid h-7 w-7 place-items-center rounded-full bg-slate-950 text-xs font-bold text-white">${index + 1}</span>
        <button type="button" class="absolute bottom-2 right-2 z-10 hidden rounded-full bg-white px-2 py-1 text-xs font-bold text-slate-950 shadow" data-retake="${index}">Retake</button>
      `;

      wrapper.querySelector("button").addEventListener("click", () => this.retake(index));
      this.thumbnailElements[index] = wrapper;
      fragment.appendChild(wrapper);
      this.updateThumbnail(index);
    }

    this.thumbnailsContainer.appendChild(fragment);
  }

  updateThumbnail(index) {
    const wrapper = this.thumbnailElements[index];
    if (!wrapper) return;

    const source = this.state.capturedPhotos[index];
    const button = wrapper.querySelector("button");
    wrapper.className = [
      "relative h-24 w-32 overflow-hidden rounded-md border bg-slate-100 shadow-sm transition",
      source ? "border-emerald-500 ring-2 ring-emerald-100" : "border-slate-200",
    ].join(" ");

    wrapper.querySelector("img")?.remove();

    if (source) {
      const image = new Image();
      image.src = source;
      image.alt = `Captured photo ${index + 1}`;
      image.className = "h-full w-full object-cover opacity-0 transition-opacity duration-150";
      image.onload = () => image.classList.remove("opacity-0");
      wrapper.insertBefore(image, wrapper.firstChild);
      button.classList.remove("hidden");
    } else {
      button.classList.add("hidden");
    }
  }

  async captureWithCountdown(duration = 3000) {
    if (this.state.isCapturing || this.state.currentPhotoIndex >= this.state.maxPhotos) return;

    this.state.isCapturing = true;
    this.captureButton.disabled = true;
    this.setStatus("");
    const remoteCapture = this.getRemoteCapture?.();
    const remoteCapturePromise = remoteCapture ? remoteCapture({ duration }) : null;

    this.overlay.classList.remove("hidden");
    this.overlay.classList.add("grid");

    for (let second = duration / 1000; second > 0; second -= 1) {
      this.number.textContent = second;
      await sleep(1000);
    }

    this.overlay.classList.add("hidden");
    this.overlay.classList.remove("grid");

    try {
      if (remoteCapturePromise) {
        await this.captureRemotePhoto(remoteCapturePromise);
      } else {
        await this.capturePhoto();
      }
    } finally {
      this.captureButton.disabled = false;
      this.state.isCapturing = false;
    }
  }

  async startAutoCapture(duration) {
    while (this.state.currentPhotoIndex < this.state.maxPhotos && !this.state.isCapturing) {
      await this.captureWithCountdown(duration);
      await sleep(AUTO_CAPTURE_PAUSE);
    }
  }

  async capturePhoto() {
    const index = this.state.currentPhotoIndex;
    if (!this.video.videoWidth || !this.video.videoHeight) {
      this.setStatus("Camera is still warming up. Try again in a moment.");
      return;
    }

    this.setStatus("Processing photo...");
    await nextFrame();

    const canvas = this.createCaptureCanvas();
    const context = canvas.getContext("2d", { alpha: false });
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(this.video, 0, 0, canvas.width, canvas.height);

    const blob = await canvasToBlob(canvas, "image/jpeg", CAPTURE_QUALITY);
    this.revokePhotoUrl(index);
    this.state.capturedPhotos[index] = URL.createObjectURL(blob);
    this.state.currentPhotoIndex += 1;

    this.updateThumbnail(index);
    this.setStatus(this.state.allPhotosCaptured() ? "All photos captured. Ready to continue." : "");
    this.onComplete(this.state.allPhotosCaptured());
  }

  async captureRemotePhoto(remoteCapturePromise) {
    const index = this.state.currentPhotoIndex;
    this.setStatus("Waiting for phone camera photo...");

    try {
      const source = await remoteCapturePromise;
      this.revokePhotoUrl(index);
      this.state.capturedPhotos[index] = source;
      this.state.currentPhotoIndex += 1;
      this.updateThumbnail(index);
      this.setStatus(this.state.allPhotosCaptured() ? "All photos captured. Ready to continue." : "Phone photo received.");
      this.onComplete(this.state.allPhotosCaptured());
    } catch (error) {
      this.setStatus(error.message || "The phone camera could not capture the photo.");
    }
  }

  createCaptureCanvas() {
    const sourceWidth = this.video.videoWidth;
    const sourceHeight = this.video.videoHeight;
    const scale = Math.min(1, MAX_CAPTURE_WIDTH / sourceWidth, MAX_CAPTURE_HEIGHT / sourceHeight);
    const canvas = document.createElement("canvas");

    canvas.width = Math.max(1, Math.round(sourceWidth * scale));
    canvas.height = Math.max(1, Math.round(sourceHeight * scale));

    return canvas;
  }

  retake(index) {
    this.revokePhotoUrl(index);
    this.state.capturedPhotos[index] = null;
    this.state.currentPhotoIndex = index;
    this.updateThumbnail(index);
    this.setStatus("");
    this.onComplete(false);
  }

  revokePhotoUrl(index) {
    const source = this.state.capturedPhotos[index];
    if (typeof source === "string" && source.startsWith("blob:")) {
      URL.revokeObjectURL(source);
    }
  }

  setStatus(message) {
    if (this.statusElement) {
      this.statusElement.textContent = message;
    }
  }
}

const canvasToBlob = (canvas, type, quality) =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not process the captured photo."));
      },
      type,
      quality,
    );
  });

const nextFrame = () =>
  new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
