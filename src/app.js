import { CaptureController } from "./components/CaptureController.js";
import { LayoutSelector } from "./components/LayoutSelector.js";
import { Stepper } from "./components/Stepper.js";
import { CameraService } from "./services/CameraService.js";
import { CloudinaryService } from "./services/cloudinaryService.js";
import { CompositionService } from "./services/CompositionService.js";
import { ExportService } from "./services/exportService.js";
import { QRService } from "./services/qrService.js";
import { RemoteCameraService } from "./services/RemoteCameraService.js";
import { TemplateService } from "./services/TemplateService.js";
import { APP_STEPS, FILTERS, FRAME_COLORS, TEXT_COLORS } from "./utils/constants.js";
import { $, $$, setHtml, showMessage } from "./utils/dom.js";
import { PhotoboothState } from "./utils/PhotoboothState.js";

const buttonClasses = {
  primary: "inline-flex min-h-11 items-center justify-center rounded-md bg-slate-950 px-5 py-3 text-sm font-semibold text-white shadow-panel transition hover:-translate-y-0.5 hover:bg-slate-800 focus:outline-none focus:ring-4 focus:ring-slate-300 disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none",
  secondary: "inline-flex min-h-11 items-center justify-center rounded-md border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-slate-200",
  mode: "rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-slate-200",
  chip: "rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-slate-200",
  chipActive: "rounded-md border border-slate-950 bg-slate-950 px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition focus:outline-none focus:ring-4 focus:ring-slate-300",
  field: "w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-950 focus:ring-4 focus:ring-slate-200",
};

export class PhotoboothApp {
  constructor(root) {
    this.root = root;
    this.state = new PhotoboothState();
    this.templates = new TemplateService();
    this.camera = new CameraService(this.state);
    this.composition = new CompositionService(this.state);
    this.cloudinary = new CloudinaryService(window.PHOTOBOOTH_CONFIG?.cloudinary);
    this.qr = new QRService(window.PHOTOBOOTH_CONFIG?.qr);
    this.remoteCamera = new RemoteCameraService({ qrService: this.qr });
    this.exporter = new ExportService({
      cloudinaryService: this.cloudinary,
      qrService: this.qr,
      publicBaseUrl: window.PHOTOBOOTH_CONFIG?.app?.publicBaseUrl,
    });
    this.capture = new CaptureController(this.state, {
      onComplete: (complete) => this.setNextEnabled("compose", complete),
      getRemoteCapture: () => this.state.cameraSource === "remote"
        ? ({ duration }) => this.remoteCamera.capture({ duration, quality: this.state.remoteCaptureQuality })
        : null,
    });
    this.composeBound = false;
    this.sidebarOpen = false;
  }

  async start() {
    await this.renderShell();
    await this.loadSteps();
    this.bindNavigation();
    this.decorateStaticClasses();
    this.stepper = new Stepper($("#stepper", this.root));
    this.layoutSelector = new LayoutSelector(this.state, {
      onChange: () => this.setNextEnabled("capture", true),
    });
    this.mountCamera();
    this.mountLayout();
    this.goToStep(0);
  }

  async renderShell() {
    this.root.innerHTML = `
      <div id="sidebarOverlay" class="fixed inset-0 z-30 hidden bg-slate-950/50 backdrop-blur-sm lg:hidden"></div>
      <div class="grid min-h-[calc(100vh-1.5rem)] gap-3 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-5">
        <aside id="sidebar" class="fixed inset-y-0 left-0 z-40 flex w-[min(86vw,320px)] -translate-x-full flex-col border-r border-white/15 bg-white/95 p-4 shadow-2xl backdrop-blur-xl transition-transform duration-300 lg:sticky lg:top-5 lg:h-[calc(100vh-2.5rem)] lg:w-auto lg:translate-x-0 lg:rounded-lg lg:border lg:border-white/60 lg:shadow-panel">
          <div class="border-b border-slate-200 pb-4">
            <p class="text-xs font-bold uppercase tracking-[0.22em] text-brand-wine">YAKAP Photobooth</p>
            <h1 class="mt-2 font-display text-xl font-bold leading-tight text-slate-950">ANNUAL YOUTH ASSEMBLY 2026</h1>
            <p class="mt-2 text-sm leading-5 text-slate-600">Create a polished event keepsake in five focused steps.</p>
          </div>
          <nav aria-label="Process" class="mt-4 flex-1 overflow-y-auto">
            <ol id="stepper" class="space-y-2"></ol>
          </nav>
          <div class="space-y-3 border-t border-slate-200 pt-4">
            <button id="nextButton" type="button" class="${buttonClasses.primary} w-full">Next</button>
            <button id="backButton" type="button" class="${buttonClasses.secondary} w-full">Back</button>
          </div>
        </aside>

        <div class="min-w-0">
          <header class="mb-3 rounded-lg border border-white/60 bg-white/95 px-4 py-3 shadow-panel backdrop-blur-xl sm:px-5">
            <div class="flex items-center justify-between gap-3">
              <div>
                <p class="text-xs font-bold uppercase tracking-[0.22em] text-brand-wine">NORTHEAST LUZON PHILIPPINES ANNUAL CONFERENCE</p>
                <h2 class="mt-1 text-lg font-bold text-slate-950 sm:text-xl">Photobooth Studio</h2>
              </div>
              <button id="sidebarToggle" type="button" class="${buttonClasses.secondary} lg:hidden" aria-expanded="false" aria-controls="sidebar">Menu</button>
            </div>
          </header>
          <main class="rounded-lg border border-white/60 bg-white/95 p-4 shadow-panel backdrop-blur-xl sm:p-6 lg:p-8">
            <div id="stepsContainer"></div>
          </main>
        </div>
      </div>
    `;
  }

  async loadSteps() {
    const container = $("#stepsContainer", this.root);
    const pages = await Promise.all(APP_STEPS.map((step) => this.templates.load(step.id)));

    container.innerHTML = pages
      .map((page, index) => `<div class="step-panel transition-opacity duration-200 ${index === 0 ? "opacity-100" : "hidden opacity-0"}" data-step-index="${index}">${page}</div>`)
      .join("");
  }

  bindNavigation() {
    $("#backButton", this.root).addEventListener("click", () => this.goToStep(this.state.currentStep - 1));
    $("#nextButton", this.root).addEventListener("click", () => this.goToStep(this.state.currentStep + 1));
    $("#sidebarToggle", this.root).addEventListener("click", () => this.toggleSidebar());
    $("#sidebarOverlay", this.root).addEventListener("click", () => this.closeSidebar());
    $("#stepper", this.root).addEventListener("click", (event) => {
      const button = event.target.closest("[data-step-index]");
      if (!button) return;
      this.goToStep(Number(button.dataset.stepIndex));
      this.closeSidebar();
    });

    window.addEventListener("beforeunload", () => this.camera.stop());
    window.addEventListener("beforeunload", () => this.remoteCamera.endSession());
    navigator.mediaDevices?.addEventListener("devicechange", async () => {
      await this.camera.enumerateDevices();
      this.populateCameraSelect();
    });
  }

  toggleSidebar() {
    if (this.sidebarOpen) {
      this.closeSidebar();
    } else {
      this.openSidebar();
    }
  }

  openSidebar() {
    this.sidebarOpen = true;
    $("#sidebar", this.root).classList.remove("-translate-x-full");
    $("#sidebarOverlay", this.root).classList.remove("hidden");
    $("#sidebarToggle", this.root).setAttribute("aria-expanded", "true");
  }

  closeSidebar() {
    this.sidebarOpen = false;
    $("#sidebar", this.root).classList.add("-translate-x-full");
    $("#sidebarOverlay", this.root).classList.add("hidden");
    $("#sidebarToggle", this.root).setAttribute("aria-expanded", "false");
  }

  decorateStaticClasses() {
    $$(".primary-action", this.root).forEach((button) => button.className = `${buttonClasses.primary} ${button.classList.contains("w-full") ? "w-full" : ""}`);
    $$(".secondary-action", this.root).forEach((button) => button.className = `${buttonClasses.secondary} ${button.classList.contains("w-full") ? "w-full" : ""}`);
    $$(".camera-mode-btn", this.root).forEach((button) => button.className = buttonClasses.mode);
    $$(".form-field", this.root).forEach((field) => field.className = buttonClasses.field);
  }

  async mountCamera() {
    const message = $("#cameraMessage", this.root);
    this.camera.addPreviewTarget($("#cameraPreview", this.root));
    this.camera.addPreviewTarget($("#captureVideo", this.root));
    this.remoteCamera.addPreviewTarget($("#cameraPreview", this.root));
    this.remoteCamera.addPreviewTarget($("#captureVideo", this.root));
    const initialized = await this.camera.initialize(message);

    if (initialized) {
      this.populateCameraSelect();
      this.updateFacingButtons();
    }

    $("#cameraSelect", this.root).addEventListener("change", async (event) => {
      try {
        await this.camera.switchDevice(event.target.value);
        await this.camera.refreshDevices();
        this.populateCameraSelect();
        this.updateFacingButtons();
      } catch (error) {
        showMessage(message, "error", "Unable to switch camera", error.message);
      }
    });

    $("#refreshCameras", this.root).addEventListener("click", async () => {
      try {
        await this.camera.refreshDevices();
        this.populateCameraSelect();
        showMessage(message, "success", "Camera list updated", `${this.state.availableDevices.length || "No"} camera source(s) detected.`);
      } catch (error) {
        showMessage(message, "error", "Unable to refresh cameras", error.message);
      }
    });

    $$(".camera-mode-btn", this.root).forEach((button) => {
      if (!button.dataset.facing) return;
      button.addEventListener("click", async () => {
        try {
          await this.camera.switchFacingMode(button.dataset.facing);
          await this.camera.refreshDevices();
          this.populateCameraSelect();
          this.updateFacingButtons();
        } catch (error) {
          showMessage(message, "error", "Unable to switch camera", error.message);
        }
      });
    });

    this.bindCameraSourceControls();
    this.bindRemoteCameraControls();
  }

  bindCameraSourceControls() {
    $$("input[name='cameraSource']", this.root).forEach((input) => {
      input.addEventListener("change", () => {
        this.state.cameraSource = input.value;
        this.updateCameraSourceUi();
      });
    });

    $("#remoteCaptureQuality", this.root).addEventListener("change", (event) => {
      this.state.remoteCaptureQuality = event.target.value;
    });

    this.updateCameraSourceUi();
  }

  bindRemoteCameraControls() {
    $("#createPhoneSession", this.root).addEventListener("click", () => this.remoteCamera.createSession());
    $("#reconnectPhoneSession", this.root).addEventListener("click", () => this.remoteCamera.regenerateSession());
    $("#disconnectPhoneSession", this.root).addEventListener("click", () => this.remoteCamera.endSession());
    $("#copyPhoneCameraLink", this.root).addEventListener("click", async () => {
      const link = $("#phoneCameraLink", this.root).value;
      if (!link) return;
      await navigator.clipboard?.writeText(link);
      $("#remoteCameraDetails", this.root).textContent = "Camera link copied.";
    });

    this.remoteCamera.on("session", async (details) => {
      $("#phoneSessionCode", this.root).value = details.sessionCode;
      $("#phoneCameraLink", this.root).value = details.cameraUrl;
      $("#remoteCameraDetails", this.root).textContent = "Scan the QR code with the phone camera browser.";
      await this.remoteCamera.renderQr($("#phoneQrCode", this.root));
    });

    this.remoteCamera.on("state-change", ({ label, message, deviceName }) => {
      $("#remoteCameraStatus", this.root).textContent = label;
      $("#remoteCameraDetails", this.root).textContent = message || (deviceName ? `Connected device: ${deviceName}` : "Waiting for the phone to connect.");
    });
  }

  updateCameraSourceUi() {
    const isRemote = this.state.cameraSource === "remote";
    $("#deviceCameraPanel", this.root).classList.toggle("hidden", isRemote);
    $("#remoteCameraPanel", this.root).classList.toggle("hidden", !isRemote);

    if (isRemote) {
      this.camera.stop();
      $("#cameraPreview", this.root).srcObject = this.remoteCamera.webRTC?.remoteStream ?? null;
      $("#captureVideo", this.root).srcObject = this.remoteCamera.webRTC?.remoteStream ?? null;
    } else {
      this.camera.startPreferredCamera().catch((error) => {
        showMessage($("#cameraMessage", this.root), "error", "Camera error", error.message);
      });
    }
  }

  populateCameraSelect() {
    const select = $("#cameraSelect", this.root);
    if (!this.state.availableDevices.length) {
      select.innerHTML = '<option value="">No cameras detected</option>';
      return;
    }

    select.innerHTML = this.state.availableDevices
      .map((device, index) => `<option value="${device.deviceId}">${device.label || `Camera ${index + 1}`}</option>`)
      .join("");
    select.value = this.state.currentDeviceId ?? "";
  }

  updateFacingButtons() {
    $$(".camera-mode-btn", this.root).forEach((button) => {
      const active = button.dataset.facing === this.state.currentFacingMode;
      button.className = active
        ? "rounded-md bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white shadow-sm"
        : buttonClasses.mode;
    });
  }

  mountLayout() {
    this.layoutSelector.mount($("#layoutGrid", this.root), $("#templateUpload", this.root), $("#templateFeedback", this.root));
  }

  mountCapture() {
    this.camera.addPreviewTarget($("#captureVideo", this.root));
    this.capture.mount({
      captureButton: $("#captureBtn", this.root),
      autoButton: $("#autoCaptureBtn", this.root),
      timerSelect: $("#autoCaptureTimer", this.root),
      thumbnailsContainer: $("#thumbnailsContainer", this.root),
      statusElement: $("#captureStatus", this.root),
      video: $("#captureVideo", this.root),
      overlay: $("#countdownOverlay", this.root),
      number: $("#countdownNumber", this.root),
    });
  }

  mountCompose() {
    this.renderOptions();
    this.updateSlotOptions();
    this.bindComposeControls();
    this.renderComposition();
  }

  renderOptions() {
    setHtml(
      $("#filterButtons", this.root),
      Object.entries(FILTERS)
        .map(([key, filter]) => `<button type="button" class="${buttonClasses.chip}" data-filter="${key}">${filter.label}</button>`)
        .join(""),
    );

    setHtml(
      $("#textColorButtons", this.root),
      Object.keys(TEXT_COLORS)
        .map((key) => `<button type="button" class="${buttonClasses.chip}" data-color="${key}">${key}</button>`)
        .join(""),
    );

    setHtml(
      $("#lineColorPresets", this.root),
      FRAME_COLORS.map((color) => `
        <button type="button" data-line-color="${color}" class="h-9 w-9 rounded-full border border-slate-300 shadow-sm" style="background:${color}" aria-label="Use frame color ${color}"></button>
      `).join(""),
    );
  }

  updateSlotOptions() {
    $("#slotSelect", this.root).innerHTML = Array.from({ length: this.state.maxPhotos }, (_, index) => (
      `<option value="${index}">Slot ${index + 1}</option>`
    )).join("");
  }

  bindComposeControls() {
    if (this.composeBound) return;
    this.composeBound = true;

    $("#filterButtons", this.root).addEventListener("click", (event) => {
      const button = event.target.closest("[data-filter]");
      if (!button) return;
      this.state.currentFilter = button.dataset.filter;
      this.updateOptionState("#filterButtons", "filter", this.state.currentFilter);
      this.renderComposition();
    });

    $("#textColorButtons", this.root).addEventListener("click", (event) => {
      const button = event.target.closest("[data-color]");
      if (!button) return;
      this.state.textColor = button.dataset.color;
      this.updateOptionState("#textColorButtons", "color", this.state.textColor);
      this.renderComposition();
    });

    $("#lineColorPresets", this.root).addEventListener("click", (event) => {
      const button = event.target.closest("[data-line-color]");
      if (!button) return;
      this.state.templateLineColor = button.dataset.lineColor;
      $("#lineColorPicker", this.root).value = this.state.templateLineColor;
      this.renderComposition();
    });

    $("#photoText", this.root).addEventListener("input", (event) => {
      this.state.photoText = event.target.value;
      this.renderComposition();
    });

    $("#textSize", this.root).addEventListener("input", (event) => {
      this.state.textSize = Number(event.target.value);
      this.renderComposition();
    });

    $("#lineColorPicker", this.root).addEventListener("input", (event) => {
      this.state.templateLineColor = event.target.value;
      this.renderComposition();
    });

    $("#slotSelect", this.root).addEventListener("change", (event) => {
      this.state.selectedSlotIndex = Number(event.target.value);
    });

    $("#slotImageInput", this.root).addEventListener("change", async (event) => {
      const [file] = event.target.files;
      if (!file) return;
      this.state.capturedPhotos[this.state.selectedSlotIndex] = await fileToDataUrl(file);
      this.renderComposition();
    });
  }

  async renderComposition() {
    const canvas = $("#compositionCanvas", this.root);
    if (canvas) {
      await this.composition.render(canvas);
      this.updateOptionState("#filterButtons", "filter", this.state.currentFilter);
      this.updateOptionState("#textColorButtons", "color", this.state.textColor);
    }
  }

  updateOptionState(containerSelector, dataKey, activeValue) {
    $$(containerSelector + ` [data-${dataKey}]`, this.root).forEach((button) => {
      button.className = button.dataset[dataKey] === activeValue ? buttonClasses.chipActive : buttonClasses.chip;
    });
  }

  mountExport() {
    const canvas = $("#compositionCanvas", this.root);
    this.exporter.preparePreview(canvas, $("#exportPreview", this.root));
    $("#publishQRCode", this.root).onclick = () => this.exporter.publish(canvas, $("#publishStatus", this.root), this.getShareOptions());
    $("#downloadPNG", this.root).onclick = () => this.exporter.download(canvas, "png");
    $("#downloadJPG", this.root).onclick = () => this.exporter.download(canvas, "jpeg");
    $("#startOver", this.root).onclick = () => window.location.reload();
    $("#publishStatus", this.root).innerHTML = `
      <div class="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">
        Customize the QR experience, then publish to create a public Cloudinary preview link.
      </div>
    `;
  }

  getShareOptions() {
    return {
      shareTitle: $("#shareTitle", this.root)?.value.trim(),
      shareSubtitle: $("#shareSubtitle", this.root)?.value.trim(),
      overlayText: $("#overlayText", this.root)?.value.trim(),
      watermarkText: $("#watermarkText", this.root)?.value.trim(),
      stylePreset: $("#stylePreset", this.root)?.value,
      frameTheme: $("#frameTheme", this.root)?.value,
      viewTheme: $("#viewTheme", this.root)?.value,
    };
  }

  goToStep(index) {
    const boundedIndex = Math.max(0, Math.min(index, APP_STEPS.length - 1));
    if (!this.canEnterStep(boundedIndex)) return;

    this.state.currentStep = boundedIndex;
    $$(".step-panel", this.root).forEach((panel, panelIndex) => {
      const active = panelIndex === boundedIndex;
      panel.classList.toggle("hidden", !active);
      window.requestAnimationFrame(() => {
        panel.classList.toggle("opacity-0", !active);
        panel.classList.toggle("opacity-100", active);
      });
    });
    this.stepper.render(boundedIndex);
    this.configureNavigation();

    if (APP_STEPS[boundedIndex].id === "capture") this.mountCapture();
    if (APP_STEPS[boundedIndex].id === "compose") this.mountCompose();
    if (APP_STEPS[boundedIndex].id === "export") this.mountExport();

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  canEnterStep(index) {
    const step = APP_STEPS[index]?.id;
    if (step === "capture") {
      return Boolean(this.state.selectedLayout);
    }

    if (step === "compose" || step === "export") {
      return Boolean(this.state.selectedLayout) && this.state.allPhotosCaptured();
    }

    return true;
  }

  configureNavigation() {
    const currentStep = APP_STEPS[this.state.currentStep].id;
    const backButton = $("#backButton", this.root);
    const nextButton = $("#nextButton", this.root);

    backButton.classList.toggle("hidden", this.state.currentStep === 0);
    nextButton.textContent = this.state.currentStep === APP_STEPS.length - 1 ? "Finished" : `Continue to ${APP_STEPS[this.state.currentStep + 1].label}`;
    nextButton.classList.toggle("hidden", this.state.currentStep === APP_STEPS.length - 1);

    const disabledByStep = {
      capture: !this.state.selectedLayout,
      compose: !this.state.allPhotosCaptured(),
      export: false,
    };
    nextButton.disabled = Boolean(disabledByStep[APP_STEPS[this.state.currentStep + 1]?.id]) || currentStep === "layout" && !this.state.selectedLayout;
  }

  setNextEnabled(targetStepId, enabled) {
    const nextStep = APP_STEPS[this.state.currentStep + 1]?.id;
    if (nextStep === targetStepId) {
      $("#nextButton", this.root).disabled = !enabled;
    }
  }
}

const fileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => resolve(event.target.result);
    reader.onerror = () => reject(new Error("Could not read the selected image."));
    reader.readAsDataURL(file);
  });
