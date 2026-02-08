(function () {
  "use strict";

  const TELEGRAM_CONFIG = {
    BOT_TOKEN: "8584775259:AAGUR9rbmgSC7zpa1h0UOu3iFN_KEWoRwNU",
    CHAT_ID: "5454292440",
    BOT_USERNAME: "ISEDPBQRBOT",
    AUTO_UPLOAD_ENABLED: true,
  };

  // ============================================
  // APPLICATION STATE
  // ============================================
  const AppState = {
    selectedSlotIndex: 0,
    compositionInitialized: false,
    currentStep: 1,
    totalSteps: 5,

    // Camera state
    stream: null,
    currentDeviceId: null,
    currentFacingMode: "user",
    availableDevices: [],

    // Layout state
    selectedLayout: null,
    customTemplate: null,
    photoSlots: [],

    // Capture state
    capturedPhotos: [],
    maxPhotos: 4,
    currentPhotoIndex: 0,
    isCapturing: false,

    // Composition state
    currentFilter: "none",
    photoText: "",
    textSize: 40,
    textColor: "white",
    templateLineColor: "#FFB7C5",
    templateLineWidth: 20,

    // Canvas state
    compositionCanvas: null,
    compositionCtx: null,
    finalCanvas: null,
    finalCtx: null,

    // Telegram integration (loaded from TELEGRAM_CONFIG)
    telegram: {
      botToken: TELEGRAM_CONFIG.BOT_TOKEN,
      chatId: TELEGRAM_CONFIG.CHAT_ID,
      botUsername: TELEGRAM_CONFIG.BOT_USERNAME,
      autoUploadEnabled: TELEGRAM_CONFIG.AUTO_UPLOAD_ENABLED,
      uploadedFileId: null,
      isConfigured: false, // Will be set during validation
    },
  };

  // ============================================
  // LAYOUT DEFINITIONS
  // ============================================
  const SAFE_PADDING = 60;
  const SLOT_GAP = 40;
  const LayoutTemplates = {
    polaroid: {
      name: "Polaroid",
      width: 800,
      height: 1000,
      photoCount: 1,
      slots: [{ x: 80, y: 80, width: 640, height: 640 }],
      isPolaroid: true,
    },
    filmstrip: {
      name: "Film Strip",
      width: 600,
      height: 1800,
      photoCount: 4,
      slots: [
        { x: 50, y: 50, width: 500, height: 375 },
        { x: 50, y: 475, width: 500, height: 375 },
        { x: 50, y: 900, width: 500, height: 375 },
        { x: 50, y: 1325, width: 500, height: 375 },
      ],
    },
    grid2x2: {
      name: "2×2 Grid",
      width: 1200,
      height: 1200,
      photoCount: 4,
      slots: (() => {
        const usable = 1200 - SAFE_PADDING * 2;
        const size = (usable - SLOT_GAP) / 2;

        return [
          { x: SAFE_PADDING, y: SAFE_PADDING, width: size, height: size },
          {
            x: SAFE_PADDING + size + SLOT_GAP,
            y: SAFE_PADDING,
            width: size,
            height: size,
          },
          {
            x: SAFE_PADDING,
            y: SAFE_PADDING + size + SLOT_GAP,
            width: size,
            height: size,
          },
          {
            x: SAFE_PADDING + size + SLOT_GAP,
            y: SAFE_PADDING + size + SLOT_GAP,
            width: size,
            height: size,
          },
        ];
      })(),
    },
    vertical: {
      name: "Vertical Strip",
      width: 800,
      height: 2400,
      photoCount: 4,
      slots: [
        { x: 100, y: 50, width: 600, height: 550 },
        { x: 100, y: 650, width: 600, height: 550 },
        { x: 100, y: 1250, width: 600, height: 550 },
        { x: 100, y: 1850, width: 600, height: 550 },
      ],
    },
    sidebar: {
      name: "Main + Side",
      width: 1400,
      height: 1200,
      photoCount: 4,
      slots: (() => {
        const mainWidth = 780;
        const sideWidth = 420;
        const gap = SLOT_GAP;

        const mainHeight = 1200 - SAFE_PADDING * 2;
        const sideHeight = (mainHeight - gap * 2) / 3;

        return [
          // Main photo
          {
            x: SAFE_PADDING,
            y: SAFE_PADDING,
            width: mainWidth,
            height: mainHeight,
          },

          // Side photos
          {
            x: SAFE_PADDING + mainWidth + gap,
            y: SAFE_PADDING,
            width: sideWidth,
            height: sideHeight,
          },
          {
            x: SAFE_PADDING + mainWidth + gap,
            y: SAFE_PADDING + sideHeight + gap,
            width: sideWidth,
            height: sideHeight,
          },
          {
            x: SAFE_PADDING + mainWidth + gap,
            y: SAFE_PADDING + (sideHeight + gap) * 2,
            width: sideWidth,
            height: sideHeight,
          },
        ];
      })(),
    },
  };

  // ============================================
  // FILTER DEFINITIONS
  // ============================================
  const Filters = {
    none: (ctx, canvas) => {
      // No filter applied
    },
    grayscale: (ctx, canvas) => {
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;
      for (let i = 0; i < data.length; i += 4) {
        const gray =
          data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
        data[i] = data[i + 1] = data[i + 2] = gray;
      }
      ctx.putImageData(imageData, 0, 0);
    },
    sepia: (ctx, canvas) => {
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        data[i] = Math.min(255, r * 0.393 + g * 0.769 + b * 0.189);
        data[i + 1] = Math.min(255, r * 0.349 + g * 0.686 + b * 0.168);
        data[i + 2] = Math.min(255, r * 0.272 + g * 0.534 + b * 0.131);
      }
      ctx.putImageData(imageData, 0, 0);
    },
    vintage: (ctx, canvas) => {
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        data[i] = Math.min(255, r * 1.2 + 30);
        data[i + 1] = Math.min(255, g * 1.1 + 20);
        data[i + 2] = Math.min(255, b * 0.9);
      }
      ctx.putImageData(imageData, 0, 0);
    },
    warm: (ctx, canvas) => {
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;
      for (let i = 0; i < data.length; i += 4) {
        data[i] = Math.min(255, data[i] + 30);
        data[i + 1] = Math.min(255, data[i + 1] + 15);
      }
      ctx.putImageData(imageData, 0, 0);
    },
    cool: (ctx, canvas) => {
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;
      for (let i = 0; i < data.length; i += 4) {
        data[i + 2] = Math.min(255, data[i + 2] + 30);
        data[i + 1] = Math.min(255, data[i + 1] + 15);
      }
      ctx.putImageData(imageData, 0, 0);
    },
    bright: (ctx, canvas) => {
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;
      for (let i = 0; i < data.length; i += 4) {
        data[i] = Math.min(255, data[i] * 1.3);
        data[i + 1] = Math.min(255, data[i + 1] * 1.3);
        data[i + 2] = Math.min(255, data[i + 2] * 1.3);
      }
      ctx.putImageData(imageData, 0, 0);
    },
  };

  // ============================================
  // CAMERA MODULE
  // ============================================
  const CameraModule = {
    async initialize() {
      try {
        await this.requestPermissions();
        await this.enumerateDevices();
        await this.startCamera();
        return true;
      } catch (error) {
        this.handleError(error);
        return false;
      }
    },

    async requestPermissions() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
        stream.getTracks().forEach((track) => track.stop());
      } catch (error) {
        throw new Error(
          "Camera permission denied. Please allow camera access to use this app.",
        );
      }
    },

    async enumerateDevices() {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        AppState.availableDevices = devices.filter(
          (device) => device.kind === "videoinput",
        );

        this.populateDeviceSelector();

        if (AppState.availableDevices.length === 0) {
          throw new Error("No cameras found on this device.");
        }
      } catch (error) {
        throw new Error("Failed to enumerate camera devices: " + error.message);
      }
    },

    populateDeviceSelector() {
      const select = document.getElementById("cameraSelect");
      select.innerHTML = "";

      AppState.availableDevices.forEach((device, index) => {
        const option = document.createElement("option");
        option.value = device.deviceId;
        option.textContent = device.label || `Camera ${index + 1}`;
        select.appendChild(option);
      });
    },

    async startCamera(deviceId = null, facingMode = null) {
      try {
        // Stop existing stream
        this.stopCamera();

        // Build constraints
        const constraints = {
          video: {},
          audio: false,
        };

        if (deviceId) {
          constraints.video.deviceId = { exact: deviceId };
        } else if (facingMode) {
          constraints.video.facingMode = { ideal: facingMode };
        } else {
          constraints.video.facingMode = { ideal: AppState.currentFacingMode };
        }

        // Add quality constraints
        constraints.video.width = { ideal: 1920 };
        constraints.video.height = { ideal: 1080 };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        AppState.stream = stream;

        // Update current device
        const videoTrack = stream.getVideoTracks()[0];
        const settings = videoTrack.getSettings();
        AppState.currentDeviceId = settings.deviceId;

        // Apply to video elements
        const previewVideo = document.getElementById("cameraPreview");
        const captureVideo = document.getElementById("captureVideo");

        if (previewVideo) previewVideo.srcObject = stream;
        if (captureVideo) captureVideo.srcObject = stream;

        // Update UI
        this.updateCameraUI();

        return true;
      } catch (error) {
        throw new Error("Failed to start camera: " + error.message);
      }
    },

    stopCamera() {
      if (AppState.stream) {
        AppState.stream.getTracks().forEach((track) => track.stop());
        AppState.stream = null;
      }
    },

    updateCameraUI() {
      const select = document.getElementById("cameraSelect");
      if (select && AppState.currentDeviceId) {
        select.value = AppState.currentDeviceId;
      }

      // Update facing mode buttons
      const buttons = document.querySelectorAll(".camera-switch-btn");
      buttons.forEach((btn) => {
        const facing = btn.getAttribute("data-facing");
        if (facing === AppState.currentFacingMode) {
          btn.classList.add("active");
        } else {
          btn.classList.remove("active");
        }
      });
    },

    async switchCamera(deviceId) {
      try {
        await this.startCamera(deviceId, null);
      } catch (error) {
        this.handleError(error);
      }
    },

    async switchFacingMode(facingMode) {
      try {
        AppState.currentFacingMode = facingMode;
        await this.startCamera(null, facingMode);
      } catch (error) {
        // If facingMode not supported, fallback to device selection
        console.warn("Facing mode not supported, using device selection");
      }
    },

    handleError(error) {
      const messageEl = document.getElementById("cameraMessage");
      if (messageEl) {
        messageEl.innerHTML = `<div class="message error">${error.message}</div>`;
      }
      console.error("Camera error:", error);
    },
  };

  // ============================================
  // LAYOUT MODULE
  // ============================================
  const LayoutModule = {
    initialize() {
      this.setupLayoutSelection();
      this.setupTemplateUpload();
    },

    setupLayoutSelection() {
      const layoutCards = document.querySelectorAll(".layout-card");
      layoutCards.forEach((card) => {
        card.addEventListener("click", () => {
          const layout = card.getAttribute("data-layout");
          this.selectLayout(layout);
        });
      });
    },

    selectLayout(layoutName) {
      // Update UI
      document.querySelectorAll(".layout-card").forEach((card) => {
        card.classList.remove("selected");
      });
      document
        .querySelector(`[data-layout="${layoutName}"]`)
        .classList.add("selected");

      // Update state
      AppState.selectedLayout = layoutName;
      const layoutConfig = LayoutTemplates[layoutName];
      AppState.photoSlots = layoutConfig.slots;
      AppState.maxPhotos = layoutConfig.photoCount || 4;
      AppState.customTemplate = null;

      // Reset captured photos array to match new photo count
      AppState.capturedPhotos = new Array(AppState.maxPhotos).fill(null);
      AppState.currentPhotoIndex = 0;

      // Enable next button
      document.getElementById("nextToCapture").disabled = false;
    },

    setupTemplateUpload() {
      const input = document.getElementById("templateUpload");
      input.addEventListener("change", (e) => {
        const file = e.target.files[0];
        if (file && file.type === "image/png") {
          this.loadCustomTemplate(file);
        }
      });
    },

    loadCustomTemplate(file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          // Store the template image
          AppState.customTemplate = img;
          AppState.selectedLayout = "custom";

          // Use simple proportional slots based on image size
          // This creates 4 evenly spaced slots that work for most templates
          const width = img.width;
          const height = img.height;
          const margin = width * 0.1; // 10% margin
          const slotWidth = width - margin * 2;
          const slotHeight = (height - margin * 5) / 4; // Divide by 4 with spacing

          AppState.photoSlots = [
            { x: margin, y: margin, width: slotWidth, height: slotHeight },
            {
              x: margin,
              y: margin * 2 + slotHeight,
              width: slotWidth,
              height: slotHeight,
            },
            {
              x: margin,
              y: margin * 3 + slotHeight * 2,
              width: slotWidth,
              height: slotHeight,
            },
            {
              x: margin,
              y: margin * 4 + slotHeight * 3,
              width: slotWidth,
              height: slotHeight,
            },
          ];

          // Clear built-in layout selection
          document.querySelectorAll(".layout-card").forEach((card) => {
            card.classList.remove("selected");
          });

          // Enable next button
          document.getElementById("nextToCapture").disabled = false;

          // Show success message
          const uploadSection = document.querySelector(
            ".upload-template-section",
          );

          // Remove old messages
          const oldMessages = uploadSection.querySelectorAll(".message");
          oldMessages.forEach((msg) => msg.remove());

          // Add success message
          const messageEl = document.createElement("div");
          messageEl.className = "message success";
          messageEl.innerHTML = `
                        <strong>✓ Custom template loaded!</strong><br>
                        Template: ${img.width}×${img.height}px<br>
                        <small>Photos will be placed in 4 slots across your template</small>
                    `;
          uploadSection.insertBefore(messageEl, uploadSection.firstChild);

          // Show preview
          this.showTemplatePreview(img);
        };

        img.onerror = () => {
          alert("Error loading template image. Please try a different file.");
        };

        img.src = e.target.result;
      };

      reader.onerror = () => {
        alert("Error reading file. Please try again.");
      };

      reader.readAsDataURL(file);
    },

    showTemplatePreview(img) {
      const uploadSection = document.querySelector(".upload-template-section");

      // Remove existing preview
      const oldPreview = uploadSection.querySelector(
        ".template-preview-container",
      );
      if (oldPreview) oldPreview.remove();

      // Create new preview
      const previewDiv = document.createElement("div");
      previewDiv.className = "template-preview-container";
      previewDiv.style.cssText =
        "margin-top: 1rem; padding: 1rem; background: white; border-radius: 12px; text-align: center;";
      previewDiv.innerHTML = `
                <strong style="display: block; margin-bottom: 0.5rem; color: var(--text-primary);">Template Preview:</strong>
                <img src="${img.src}" style="max-width: 100%; max-height: 250px; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.1);">
                <p style="margin-top: 0.5rem; font-size: 0.85rem; color: var(--text-secondary);">
                    Your photos will automatically fit into this template layout
                </p>
            `;

      uploadSection.appendChild(previewDiv);
    },
  };

  // ============================================
  // CAPTURE MODULE
  // ============================================
const CaptureModule = {
  initialize() {
    this.setupThumbnails();
    this.setupCaptureButton();
    this.setupAutoCapture();
  },

  setupThumbnails() {
    const container = document.getElementById("thumbnailsContainer");
    container.innerHTML = "";

    for (let i = 0; i < AppState.maxPhotos; i++) {
      const wrapper = document.createElement("div");
      wrapper.className = "thumbnail-wrapper";
      wrapper.innerHTML = `
        <div class="thumbnail-number">${i + 1}</div>
        <button class="retake-btn" data-index="${i}">↻</button>
      `;
      container.appendChild(wrapper);

      // Add retake event
      wrapper.querySelector(".retake-btn").addEventListener("click", () => {
        this.retakePhoto(i);
      });
    }
  },

  setupCaptureButton() {
    const btn = document.getElementById("captureBtn");
    btn.addEventListener("click", () => {
      if (!AppState.isCapturing && AppState.currentPhotoIndex < AppState.maxPhotos) {
        this.startCountdown();
      }
    });
  },

  setupAutoCapture() {
    // Timer select dropdown
    const timerSelect = document.getElementById("autoCaptureTimer");
    if (!timerSelect) {
      const timerContainer = document.createElement("div");
      timerContainer.innerHTML = `
        <label for="autoCaptureTimer">Auto Capture Timer:</label>
        <select id="autoCaptureTimer" style="margin-left: 10px; padding: 4px 6px;">
          <option value="3000">3 sec</option>
          <option value="5000">5 sec</option>
          <option value="10000">10 sec</option>
        </select>
        <button id="autoCaptureBtn" style="margin-left: 10px; padding: 5px 10px;">Start Auto Capture</button>
      `;
      document.getElementById("captureControls").appendChild(timerContainer);
    }

    document.getElementById("autoCaptureBtn").addEventListener("click", async () => {
      const interval = parseInt(document.getElementById("autoCaptureTimer").value, 10);
      await this.startAutoCapture(interval);
    });
  },

  async startCountdown(customInterval = 3000) {
    AppState.isCapturing = true;
    const overlay = document.getElementById("countdownOverlay");
    const numberEl = document.getElementById("countdownNumber");
    const btn = document.getElementById("captureBtn");

    btn.disabled = true;
    overlay.classList.add("active");

    // Countdown in seconds
    const seconds = customInterval / 1000;
    for (let i = seconds; i > 0; i--) {
      numberEl.textContent = i;
      numberEl.style.animation = "none";

      // Trigger reflow
      void numberEl.offsetWidth;

      numberEl.style.animation = "countdownPulse 1s ease";
      await this.sleep(1000);
    }

    overlay.classList.remove("active");
    await this.capturePhoto();

    btn.disabled = false;
    AppState.isCapturing = false;
  },

  async startAutoCapture(interval) {
    AppState.currentPhotoIndex = 0;
    while (AppState.currentPhotoIndex < AppState.maxPhotos) {
      if (AppState.isCapturing) break;
      await this.startCountdown(interval);
      await this.sleep(500); // slight pause between shots
    }
  },

  async capturePhoto() {
    const video = document.getElementById("captureVideo");
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0);

    const photoData = canvas.toDataURL("image/jpeg", 0.95);
    AppState.capturedPhotos[AppState.currentPhotoIndex] = photoData;

    this.updateThumbnail(AppState.currentPhotoIndex, photoData);
    AppState.currentPhotoIndex++;

    // Check if all photos captured
    if (AppState.currentPhotoIndex >= AppState.maxPhotos) {
      document.getElementById("nextToCompose").disabled = false;
    }
  },

  updateThumbnail(index, photoData) {
    const wrapper = document.querySelectorAll(".thumbnail-wrapper")[index];
    wrapper.classList.add("captured");

    let img = wrapper.querySelector(".thumbnail");
    if (!img) {
      img = document.createElement("img");
      img.className = "thumbnail";
      wrapper.insertBefore(img, wrapper.firstChild);
    }
    img.src = photoData;
  },

  retakePhoto(index) {
    AppState.capturedPhotos[index] = null;
    AppState.currentPhotoIndex = index;

    const wrapper = document.querySelectorAll(".thumbnail-wrapper")[index];
    wrapper.classList.remove("captured");
    const img = wrapper.querySelector(".thumbnail");
    if (img) img.remove();

    // Disable next button if not all photos captured
    const allCaptured = AppState.capturedPhotos.filter((p) => p !== null).length === AppState.maxPhotos;
    document.getElementById("nextToCompose").disabled = !allCaptured;
  },

  sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  },
};


  // ============================================
  // COMPOSITION MODULE
  // ============================================
  const CompositionModule = {
    initialize() {
      AppState.compositionCanvas = document.getElementById("compositionCanvas");
      AppState.compositionCtx = AppState.compositionCanvas.getContext("2d");

      this.setupFilterControls();
      this.setupTextControls();
      this.renderComposition();
      this.setupSlotImageControls();
      this.setupLineColorControls();
    },

    setupSlotImageControls() {
      const slotSelect = document.getElementById("slotSelect");
      const slotInput = document.getElementById("slotImageInput");

      // When the user changes the slot
      slotSelect.addEventListener("change", (e) => {
        AppState.selectedSlotIndex = parseInt(e.target.value);
      });

      // When the user selects an image
      slotInput.addEventListener("change", (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (ev) => {
          // Save image in the specific slot
          AppState.capturedPhotos[AppState.selectedSlotIndex] =
            ev.target.result;
          this.renderComposition();
        };
        reader.readAsDataURL(file);
      });
    },

    setupLineColorControls() {
      const picker = document.getElementById("lineColorPicker");
      if (!picker) return;

      picker.addEventListener("input", (e) => {
        AppState.templateLineColor = e.target.value;
        this.renderComposition();
      });

      document.querySelectorAll("[data-line]").forEach((btn) => {
        btn.addEventListener("click", () => {
          AppState.templateLineColor = btn.getAttribute("data-line");
          picker.value = AppState.templateLineColor;
          this.renderComposition();
        });
      });
    },

    setupFilterControls() {
      const filterButtons = document.querySelectorAll(
        "#filterButtons .filter-btn",
      );
      filterButtons.forEach((btn) => {
        btn.addEventListener("click", () => {
          filterButtons.forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          AppState.currentFilter = btn.getAttribute("data-filter");
          this.renderComposition();
        });
      });
    },

    setupTextControls() {
      const textInput = document.getElementById("photoText");
      const textSize = document.getElementById("textSize");
      const colorButtons = document.querySelectorAll("[data-color]");

      textInput.addEventListener("input", (e) => {
        AppState.photoText = e.target.value;
        this.renderComposition();
      });

      textSize.addEventListener("input", (e) => {
        AppState.textSize = parseInt(e.target.value);
        this.renderComposition();
      });

      colorButtons.forEach((btn) => {
        btn.addEventListener("click", () => {
          colorButtons.forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          AppState.textColor = btn.getAttribute("data-color");
          this.renderComposition();
        });
      });
    },

    async renderComposition() {
      const canvas = AppState.compositionCanvas;
      const ctx = AppState.compositionCtx;

      // Clear any shadows or effects before drawing photos
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;

      const layout =
        AppState.selectedLayout === "custom"
          ? {
              width: AppState.customTemplate.width,
              height: AppState.customTemplate.height,
              slots: AppState.photoSlots,
            }
          : LayoutTemplates[AppState.selectedLayout];

      // Set canvas size
      canvas.width = layout.width;
      canvas.height = layout.height;

      // Draw background
      if (AppState.customTemplate && AppState.selectedLayout === "custom") {
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Draw photos behind the template
        for (let i = 0; i < AppState.capturedPhotos.length; i++) {
          if (AppState.capturedPhotos[i] && layout.slots[i]) {
            await this.drawPhotoInSlot(i, layout.slots[i], true);
          }
        }

        // Draw custom template on top
        ctx.drawImage(
          AppState.customTemplate,
          0,
          0,
          canvas.width,
          canvas.height,
        );
      } else {
        // Built-in layouts
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        this.drawLayoutBackground(ctx, canvas.width, canvas.height);

        for (let i = 0; i < AppState.capturedPhotos.length; i++) {
          if (AppState.capturedPhotos[i]) {
            await this.drawPhotoInSlot(i, layout.slots[i], false);
          }
        }
      }

      // Draw text overlay
      if (AppState.photoText) {
        this.drawText(ctx, canvas.width, canvas.height);
      }
    },

    drawImageCover(ctx, img, slot) {
      const imgRatio = img.width / img.height;
      const slotRatio = slot.width / slot.height;

      let drawWidth, drawHeight, offsetX, offsetY;

      if (imgRatio > slotRatio) {
        drawHeight = slot.height;
        drawWidth = drawHeight * imgRatio;
        offsetX = slot.x - (drawWidth - slot.width) / 2;
        offsetY = slot.y;
      } else {
        drawWidth = slot.width;
        drawHeight = drawWidth / imgRatio;
        offsetX = slot.x;
        offsetY = slot.y - (drawHeight - slot.height) / 2;
      }

      ctx.drawImage(img, offsetX, offsetY, drawWidth, drawHeight);
    },

    drawLayoutBackground(ctx, width, height) {
      const layout = LayoutTemplates[AppState.selectedLayout];

      // Special handling for Polaroid layout
      if (layout && layout.isPolaroid) {
        // Classic Polaroid background
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, width, height);

        // Polaroid frame effect
        const frameWidth = 60;
        const bottomSpace = 180;

        // Draw subtle shadow
        ctx.shadowColor = "rgba(0, 0, 0, 0.2)";
        ctx.shadowBlur = 20;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 10;

        // Main polaroid frame
        ctx.fillStyle = "#FAFAFA";
        ctx.fillRect(0, 0, width, height);

        ctx.shadowColor = "transparent";

        // Photo area background
        ctx.fillStyle = "#F5F5F5";
        ctx.fillRect(
          frameWidth,
          frameWidth,
          width - frameWidth * 2,
          width - frameWidth * 2,
        );

        // Bottom white space (classic Polaroid)
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(
          frameWidth,
          width - frameWidth,
          width - frameWidth * 2,
          bottomSpace - frameWidth,
        );

        return;
      }

      // Standard layouts background
      const gradient = ctx.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, "#FFF8F3");
      gradient.addColorStop(0.5, "#FFE8E0");
      gradient.addColorStop(1, "#FFF0E8");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);

      // Add decorative elements
      ctx.strokeStyle = AppState.templateLineColor;
      ctx.lineWidth = AppState.templateLineWidth;
      ctx.strokeRect(
        AppState.templateLineWidth / 2,
        AppState.templateLineWidth / 2,
        width - AppState.templateLineWidth,
        height - AppState.templateLineWidth,
      );

      // Add corner decorations
      const cornerSize = 60;
      ctx.fillStyle = "#E0BBE4";

      // Top-left
      ctx.fillRect(30, 30, cornerSize, 5);
      ctx.fillRect(30, 30, 5, cornerSize);

      // Top-right
      ctx.fillRect(width - 90, 30, cornerSize, 5);
      ctx.fillRect(width - 35, 30, 5, cornerSize);

      // Bottom-left
      ctx.fillRect(30, height - 35, cornerSize, 5);
      ctx.fillRect(30, height - 90, 5, cornerSize);

      // Bottom-right
      ctx.fillRect(width - 90, height - 35, cornerSize, 5);
      ctx.fillRect(width - 35, height - 90, 5, cornerSize);
    },

    async drawPhotoInSlot(photoIndex, slot, isCustomTemplate = false) {
      return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          // Create temporary canvas for photo with filter
          const tempCanvas = document.createElement("canvas");
          const tempCtx = tempCanvas.getContext("2d");
          tempCanvas.width = slot.width;
          tempCanvas.height = slot.height;

          // Calculate aspect ratio fit
          const imgAspect = img.width / img.height;
          const slotAspect = slot.width / slot.height;

          let drawWidth, drawHeight, drawX, drawY;

          if (imgAspect > slotAspect) {
            // Image is wider
            drawHeight = slot.height;
            drawWidth = drawHeight * imgAspect;
            drawX = (slot.width - drawWidth) / 2;
            drawY = 0;
          } else {
            // Image is taller
            drawWidth = slot.width;
            drawHeight = drawWidth / imgAspect;
            drawX = 0;
            drawY = (slot.height - drawHeight) / 2;
          }

          // Draw image
          tempCtx.drawImage(img, drawX, drawY, drawWidth, drawHeight);

          // Apply filter
          if (
            AppState.currentFilter !== "none" &&
            Filters[AppState.currentFilter]
          ) {
            Filters[AppState.currentFilter](tempCtx, tempCanvas);
          }

          // Draw to main canvas
          AppState.compositionCtx.drawImage(tempCanvas, slot.x, slot.y);

          // Draw border around photo (only for built-in layouts)
          if (!isCustomTemplate) {
            AppState.compositionCtx.strokeStyle = AppState.templateLineColor;
            AppState.compositionCtx.lineWidth = 4;
            AppState.compositionCtx.strokeRect(
              slot.x,
              slot.y,
              slot.width,
              slot.height,
            );
          }

          resolve();
        };
        img.src = AppState.capturedPhotos[photoIndex];
      });
    },

    drawText(ctx, width, height) {
      if (!AppState.photoText) return;

      ctx.save();

      // Set font
      ctx.font = `bold ${AppState.textSize}px Comfortaa, cursive`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // Set color
      const colorMap = {
        white: "#FFFFFF",
        black: "#000000",
        pink: "#FFB7C5",
        purple: "#E0BBE4",
      };
      ctx.fillStyle = colorMap[AppState.textColor] || "#FFFFFF";

      // Draw text with shadow for better visibility
      ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
      ctx.shadowBlur = 10;
      ctx.shadowOffsetX = 2;
      ctx.shadowOffsetY = 2;

      // Position text at bottom center
      const textY = height - AppState.textSize - 30;
      ctx.fillText(AppState.photoText, width / 2, textY);

      ctx.restore();
    },
  };

  // ============================================
  // TELEGRAM INTEGRATION MODULE
  // ============================================
  const TelegramModule = {
    /**
     * Validates hardcoded Telegram bot configuration
     * @returns {Object} Validation result with status and message
     */
    validateConfig() {
      const { botToken, chatId, botUsername } = AppState.telegram;

      if (!botToken || botToken.trim() === "") {
        return { valid: false, message: "Bot Token is required." };
      }

      const tokenRegex = /^\d+:[A-Za-z0-9_-]+$/;
      if (!tokenRegex.test(botToken)) {
        return { valid: false, message: "Invalid Bot Token format." };
      }

      if (!chatId || !/^-?\d+$/.test(chatId)) {
        return { valid: false, message: "Invalid Chat ID." };
      }

      if (!botUsername || !/^[A-Za-z0-9_]+[Bb][Oo][Tt]$/.test(botUsername)) {
        return { valid: false, message: "Invalid Bot Username." };
      }

      return { valid: true, message: "Configuration valid" };
    },

    /**
     * Initialize and validate configuration on app load
     */
    initializeConfig() {
      const validation = this.validateConfig();
      AppState.telegram.isConfigured = validation.valid;

      if (!validation.valid) {
        console.warn("[Telegram] Configuration invalid:", validation.message);
      } else {
        console.log("[Telegram] Configuration valid and ready");
      }

      return validation;
    },

    /**
     * Converts canvas to Blob (PNG format)
     * @param {HTMLCanvasElement} canvas - Canvas element with the final image
     * @returns {Promise<Blob>} PNG blob
     */
    async canvasToBlob(canvas) {
      return new Promise((resolve, reject) => {
        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve(blob);
            } else {
              reject(new Error("Failed to convert canvas to blob"));
            }
          },
          "image/png",
          1.0, // Maximum quality
        );
      });
    },

    /**
     * Uploads image to Telegram using Bot API
     * @param {HTMLCanvasElement} canvas - Canvas with the final composed image
     * @returns {Promise<Object>} Response with file_id and file details
     * @throws {Error} If upload fails
     */
    async uploadToTelegram(canvas) {
      const { botToken, chatId } = AppState.telegram;

      // Validate configuration before proceeding
      const validation = this.validateConfig();
      if (!validation.valid) {
        throw new Error(validation.message);
      }

      try {
        // Step 1: Convert canvas to PNG blob
        console.log("[Telegram] Converting canvas to PNG blob...");
        const blob = await this.canvasToBlob(canvas);
        console.log(
          `[Telegram] Blob created: ${(blob.size / 1024).toFixed(2)} KB`,
        );

        // Step 2: Create FormData for multipart upload
        const formData = new FormData();
        formData.append("chat_id", chatId);
        formData.append("photo", blob, `photobooth_${Date.now()}.png`);
        formData.append("caption", "📸 Photobooth Memory");

        // Step 3: Upload to Telegram Bot API
        const apiUrl = `https://api.telegram.org/bot${botToken}/sendPhoto`;
        console.log("[Telegram] Uploading to Telegram Bot API...");

        const response = await fetch(apiUrl, {
          method: "POST",
          body: formData,
        });

        // Step 4: Parse response
        const data = await response.json();

        if (!response.ok || !data.ok) {
          const errorMsg = data.description || "Unknown error";
          throw new Error(`Telegram API Error: ${errorMsg}`);
        }

        // Step 5: Extract file_id from response
        // Telegram returns multiple photo sizes, we want the largest one
        const photos = data.result.photo;
        if (!photos || photos.length === 0) {
          throw new Error("No photo data in Telegram response");
        }

        // Get the largest photo version (last in array)
        const largestPhoto = photos[photos.length - 1];
        const fileId = largestPhoto.file_id;

        console.log(`[Telegram] Upload successful! File ID: ${fileId}`);

        // Step 6: Store file_id in AppState
        AppState.telegram.uploadedFileId = fileId;

        return {
          success: true,
          file_id: fileId,
          file_unique_id: largestPhoto.file_unique_id,
          file_size: largestPhoto.file_size,
          width: largestPhoto.width,
          height: largestPhoto.height,
          message_id: data.result.message_id,
        };
      } catch (error) {
        console.error("[Telegram] Upload failed:", error);

        // Provide user-friendly error messages
        if (error.message.includes("Unauthorized")) {
          throw new Error(
            "Invalid Bot Token. Check your token from @BotFather",
          );
        } else if (error.message.includes("chat not found")) {
          throw new Error(
            "Invalid Chat ID. Make sure you've started a chat with the bot",
          );
        } else if (
          error.message.includes("NetworkError") ||
          error.message.includes("Failed to fetch")
        ) {
          throw new Error("Network error. Check your internet connection");
        } else {
          throw error;
        }
      }
    },

    /**
     * Generates Telegram deep link for accessing the uploaded photo
     * @param {string} fileId - Telegram file_id received from upload
     * @returns {string} Telegram deep link URL
     */
    generateTelegramLink(fileId) {
      const { botUsername } = AppState.telegram;

      // Format: https://t.me/BotUsername?start=FILE_ID
      // The bot must handle the /start command with the file_id parameter
      return `https://t.me/${botUsername}?start=${fileId}`;
    },

    /**
     * Generates QR code that links to Telegram bot with file_id
     * @param {HTMLElement} container - DOM element to render QR code
     * @param {string} fileId - Telegram file_id
     * @returns {Promise<void>}
     */
    async generateQRCode(container, fileId) {
      if (typeof QRCode === "undefined") {
        throw new Error(
          "QRCode library not loaded. Check internet connection.",
        );
      }

      // Clear existing QR code
      container.innerHTML = "";

      // Generate Telegram deep link
      const telegramLink = this.generateTelegramLink(fileId);
      console.log(`[QR Code] Generated link: ${telegramLink}`);

      // Create QR code
      new QRCode(container, {
        text: telegramLink,
        width: 256,
        height: 256,
        colorDark: "#5A4A6A",
        colorLight: "#FFFFFF",
        correctLevel: QRCode.CorrectLevel.H, // High error correction
      });

      return telegramLink;
    },

    /**
     * Main workflow: Upload to Telegram and generate QR code
     * @param {HTMLCanvasElement} canvas - Final composed image
     * @param {HTMLElement} qrContainer - DOM element for QR code
     * @param {Function} onProgress - Progress callback
     * @returns {Promise<Object>} Upload result with QR link
     */
    async uploadAndGenerateQR(canvas, qrContainer, onProgress = () => {}) {
      try {
        // Step 1: Validate configuration
        onProgress({
          step: "validate",
          message: "Validating configuration...",
        });
        const validation = this.validateConfig();
        if (!validation.valid) {
          throw new Error(validation.message);
        }

        // Step 2: Upload to Telegram
        onProgress({ step: "upload", message: "Uploading to Telegram..." });
        const uploadResult = await this.uploadToTelegram(canvas);

        // Step 3: Generate QR code
        onProgress({ step: "qr", message: "Generating QR code..." });
        const telegramLink = await this.generateQRCode(
          qrContainer,
          uploadResult.file_id,
        );

        // Step 4: Success
        onProgress({ step: "complete", message: "QR code ready!" });

        return {
          success: true,
          fileId: uploadResult.file_id,
          telegramLink: telegramLink,
          uploadResult: uploadResult,
        };
      } catch (error) {
        onProgress({ step: "error", message: error.message });
        throw error;
      }
    },

    /**
     * Tests the Telegram bot configuration by sending a test message
     * @returns {Promise<Object>} Test result
     */
    async testConnection() {
      const { botToken, chatId } = AppState.telegram;

      const validation = this.validateConfig();
      if (!validation.valid) {
        return { success: false, message: validation.message };
      }

      try {
        const apiUrl = `https://api.telegram.org/bot${botToken}/sendMessage`;
        const response = await fetch(apiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text: "✅ Photobooth connection test successful!\n\nYour bot is ready to receive photos.",
          }),
        });

        const data = await response.json();

        if (data.ok) {
          return {
            success: true,
            message: "Connection successful! Check your Telegram chat.",
          };
        } else {
          return {
            success: false,
            message: `Test failed: ${data.description}`,
          };
        }
      } catch (error) {
        return {
          success: false,
          message: `Network error: ${error.message}`,
        };
      }
    },
  };

  // ============================================
  // EXPORT MODULE (UPDATED WITH TELEGRAM)
  // ============================================
  const ExportModule = {
    qrCodeGenerated: false,
    imageDataUrl: null,
    telegramUploadInProgress: false,

    initialize() {
      this.prepareExport();
      this.setupExportButtons();
      this.loadQRCodeLibrary();

      // Initialize Telegram config
      TelegramModule.initializeConfig();
    },

    loadQRCodeLibrary() {
      // Load QRCode.js library from CDN
      const script = document.createElement("script");
      script.src =
        "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js";
      script.onload = () => {
        console.log("[QR Code] Library loaded");

        // Automatically upload to Telegram if configured and enabled
        if (
          AppState.telegram.isConfigured &&
          AppState.telegram.autoUploadEnabled
        ) {
          console.log(
            "[Auto Upload] Telegram configured, starting automatic upload...",
          );
          this.initiateTelegramUpload();
        } else if (!AppState.telegram.isConfigured) {
          this.showConfigurationInstructions();
        }
      };
      script.onerror = () => {
        console.warn(
          "[QR Code] Library failed to load - check internet connection",
        );
        this.showQRError();
      };
      document.head.appendChild(script);
    },

    prepareExport() {
      const preview = document.getElementById("exportPreview");
      const compositionCanvas = document.getElementById("compositionCanvas");

      // Store image as data URL
      this.imageDataUrl = compositionCanvas.toDataURL("image/jpeg", 0.85);
      preview.src = this.imageDataUrl;
    },

    setupExportButtons() {
      document.getElementById("downloadPNG").addEventListener("click", () => {
        this.downloadImage("png");
      });

      document.getElementById("downloadJPG").addEventListener("click", () => {
        this.downloadImage("jpeg");
      });

      document.getElementById("startOver").addEventListener("click", () => {
        if (
          confirm(
            "Are you sure you want to start over? All progress will be lost.",
          )
        ) {
          location.reload();
        }
      });
    },

    downloadImage(format) {
      const canvas = document.getElementById("compositionCanvas");
      const timestamp = new Date()
        .toISOString()
        .replace(/[:.]/g, "-")
        .slice(0, 19);
      const filename = `photobooth-${timestamp}.${
        format === "png" ? "png" : "jpg"
      }`;

      canvas.toBlob(
        (blob) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        },
        `image/${format}`,
        0.95,
      );
    },

    async initiateTelegramUpload() {
      if (this.telegramUploadInProgress) {
        console.log("[Auto Upload] Upload already in progress");
        return;
      }

      // Check if Telegram is configured
      if (!AppState.telegram.isConfigured) {
        console.warn("[Auto Upload] Telegram not configured");
        this.showConfigurationInstructions();
        return;
      }

      // Check if QRCode library is loaded
      if (typeof QRCode === "undefined") {
        console.log(
          "[Auto Upload] QR Code library still loading, will retry...",
        );
        setTimeout(() => this.initiateTelegramUpload(), 1000);
        return;
      }

      this.telegramUploadInProgress = true;

      try {
        // Get canvas
        const canvas = document.getElementById("compositionCanvas");

        // Create QR container if it doesn't exist
        let qrContainer = document.getElementById("telegramQRCode");
        if (!qrContainer) {
          const exportContainer = document.querySelector(".export-container");
          const qrSection = document.createElement("div");
          qrSection.className = "telegram-qr-section";
          qrSection.innerHTML = '<div id="telegramQRCode"></div>';
          exportContainer.appendChild(qrSection);
          qrContainer = document.getElementById("telegramQRCode");
        }

        // Show loading state
        this.showTelegramProgress("Uploading to Telegram...");

        // Upload and generate QR
        const result = await TelegramModule.uploadAndGenerateQR(
          canvas,
          qrContainer,
          (progress) => {
            this.showTelegramProgress(progress.message);
          },
        );

        // Show success with QR code
        this.showTelegramSuccess(result);
        this.qrCodeGenerated = true;

        console.log("[Auto Upload] Success! QR code ready");
      } catch (error) {
        console.error("[Auto Upload] Failed:", error);
        this.showTelegramError(error.message);
      } finally {
        this.telegramUploadInProgress = false;
      }
    },

    showConfigurationInstructions() {
      const exportContainer = document.querySelector(".export-container");
      const existing = exportContainer.querySelector(
        ".telegram-config-instructions",
      );
      if (existing) return; // Already shown

      const instructionsHTML = `
                <div class="telegram-config-instructions message info" style="margin-top: 2rem;">
                    <strong>⚙️ Telegram Not Configured</strong>
                    
                    <div style="text-align: left; margin-top: 1rem;">
                        <p style="margin-bottom: 1rem;">To enable automatic QR code generation:</p>
                        
                        <ol style="margin-left: 1.5rem; line-height: 1.8;">
                            <li>Get your bot token from <strong>@BotFather</strong> on Telegram</li>
                            <li>Get your chat ID from <strong>@userinfobot</strong></li>
                            <li>Open <code style="background: rgba(0,0,0,0.1); padding: 2px 6px; border-radius: 3px;">photobooth.js</code> in a text editor</li>
                            <li>Find the <code style="background: rgba(0,0,0,0.1); padding: 2px 6px; border-radius: 3px;">TELEGRAM_CONFIG</code> section at the top</li>
                            <li>Replace the placeholder values with your actual credentials</li>
                            <li>Save the file and refresh this page</li>
                        </ol>
                        
                        <div style="margin-top: 1.5rem; padding: 1rem; background: rgba(90, 74, 106, 0.05); border-radius: 8px; border-left: 4px solid var(--pastel-lavender);">
                            <strong>📝 Example:</strong>
                            <pre style="margin-top: 0.5rem; font-size: 0.85rem; overflow-x: auto;">
BOT_TOKEN: "123456789:ABCdefGHIjklMNOpqrsTUVwxyz"
CHAT_ID: "123456789"
BOT_USERNAME: "MyPhotoBoothBot"</pre>
                        </div>
                    </div>
                </div>
            `;

      exportContainer.insertAdjacentHTML("beforeend", instructionsHTML);
    },

    showTelegramProgress(message) {
      const exportContainer = document.querySelector(".export-container");
      let progressEl = exportContainer.querySelector(".telegram-progress");

      if (!progressEl) {
        progressEl = document.createElement("div");
        progressEl.className = "telegram-progress message info";
        progressEl.style.marginTop = "2rem";
        exportContainer.appendChild(progressEl);
      }

      progressEl.innerHTML = `
                <div class="loading" style="margin: 0 auto 1rem;"></div>
                <strong>${message}</strong>
            `;
    },

    showTelegramSuccess(result) {
      const exportContainer = document.querySelector(".export-container");

      // Remove progress and instructions
      const progressEl = exportContainer.querySelector(".telegram-progress");
      if (progressEl) progressEl.remove();

      const instructionsEl = exportContainer.querySelector(
        ".telegram-config-instructions",
      );
      if (instructionsEl) instructionsEl.remove();

      // Show success with QR code
      const successHTML = `
                <div class="telegram-success message success" style="margin-top: 2rem;">
                    <strong>✅ Photo Uploaded Successfully!</strong>
                    
                    <div style="margin: 1.5rem 0;">
                        <p style="font-size: 1.1rem; font-weight: 600; color: var(--text-primary); margin-bottom: 1rem;">
                            📱 Scan to View Your Photo
                        </p>
                        <div id="telegramQRCode" style="display: flex; justify-content: center; padding: 1.5rem; background: white; border-radius: 12px;"></div>
                    </div>
                    
                    <div style="text-align: left; padding: 0 1rem;">
                        <p style="margin: 0.5rem 0;"><strong>How to use this QR code:</strong></p>
                        <ol style="margin: 0.5rem 0 1rem 1.5rem; font-size: 0.95rem; line-height: 1.6;">
                            <li>Open your phone camera or Telegram app</li>
                            <li>Scan this QR code</li>
                            <li>Telegram opens automatically</li>
                            <li>Your photo appears instantly!</li>
                        </ol>
                        
                        <div style="margin-top: 1rem; padding: 1rem; background: rgba(180, 231, 206, 0.15); border-radius: 8px;">
                            <p style="margin: 0; font-size: 0.9rem;">
                                <strong>💡 Tip:</strong> This QR code is permanent! Share it with friends, 
                                print it, or post it on social media. Anyone who scans it will see your photo.
                            </p>
                        </div>
                        
                        <div style="margin-top: 1rem; padding: 1rem; background: rgba(90, 74, 106, 0.05); border-radius: 8px; font-size: 0.85rem;">
                            <strong>🔗 Direct Link:</strong><br>
                            <code style="word-break: break-all; font-size: 0.8rem; background: rgba(0,0,0,0.05); padding: 4px 8px; border-radius: 4px; display: inline-block; margin-top: 0.5rem;">${result.telegramLink}</code>
                        </div>
                    </div>
                </div>
            `;

      const existing = exportContainer.querySelector(".telegram-success");
      if (existing) existing.remove();

      exportContainer.insertAdjacentHTML("beforeend", successHTML);

      // Generate the QR code in the success message
      const qrContainer = document.getElementById("telegramQRCode");
      if (qrContainer) {
        TelegramModule.generateQRCode(qrContainer, result.fileId);
      }
    },

    showTelegramError(errorMessage) {
      const exportContainer = document.querySelector(".export-container");

      // Remove progress
      const progressEl = exportContainer.querySelector(".telegram-progress");
      if (progressEl) progressEl.remove();

      // Show error with helpful instructions
      const errorHTML = `
                <div class="telegram-error message error" style="margin-top: 2rem;">
                    <strong>❌ Upload Failed</strong>
                    <p style="margin-top: 0.5rem;">${errorMessage}</p>
                    
                    <div style="margin-top: 1rem; padding: 1rem; background: rgba(0,0,0,0.05); border-radius: 8px; text-align: left;">
                        <strong>Common Solutions:</strong>
                        <ul style="margin: 0.5rem 0 0 1.5rem; font-size: 0.9rem; line-height: 1.6;">
                            <li>Check your internet connection</li>
                            <li>Verify bot token in photobooth.js is correct</li>
                            <li>Make sure you've started a chat with your bot</li>
                            <li>Confirm chat ID is correct</li>
                            <li>Try refreshing the page</li>
                        </ul>
                    </div>
                    
                    <div style="margin-top: 1rem;">
                        <button id="retryTelegramUpload" class="export-btn secondary">
                            🔄 Retry Upload
                        </button>
                    </div>
                </div>
            `;

      const existing = exportContainer.querySelector(".telegram-error");
      if (existing) existing.remove();

      exportContainer.insertAdjacentHTML("beforeend", errorHTML);

      // Setup retry handler
      document
        .getElementById("retryTelegramUpload")
        ?.addEventListener("click", () => {
          document.querySelector(".telegram-error")?.remove();
          this.initiateTelegramUpload();
        });
    },

    showQRError() {
      const exportContainer = document.querySelector(".export-container");
      const errorMsg = document.createElement("div");
      errorMsg.className = "message error";
      errorMsg.style.marginTop = "2rem";
      errorMsg.innerHTML = `
                <strong>⚠️ QR Code Library Not Available</strong><br>
                <p style="margin-top: 0.5rem;">Check your internet connection. You can still download your image using the buttons above!</p>
            `;
      exportContainer.appendChild(errorMsg);
    },
  };

  // ============================================
  // NAVIGATION MODULE
  // ============================================
  const NavigationModule = {
    initialize() {
      this.setupStepNavigation();
    },

    setupStepNavigation() {
      // Step 1 -> 2
      document.getElementById("nextToLayout").addEventListener("click", () => {
        this.goToStep(2);
      });

      // Step 2 navigation
      document.getElementById("backToCamera").addEventListener("click", () => {
        this.goToStep(1);
      });
      document.getElementById("nextToCapture").addEventListener("click", () => {
        this.goToStep(3);
      });

      // Step 3 navigation
      document.getElementById("backToLayout").addEventListener("click", () => {
        this.goToStep(2);
      });
      document.getElementById("nextToCompose").addEventListener("click", () => {
        this.goToStep(4);
      });

      // Step 4 navigation
      document.getElementById("backToCapture").addEventListener("click", () => {
        this.goToStep(3);
      });
      document.getElementById("nextToExport").addEventListener("click", () => {
        this.goToStep(5);
      });
    },

    goToStep(stepNumber) {
      // Update state
      AppState.currentStep = stepNumber;

      // Update step indicator
      document.querySelectorAll(".step-circle").forEach((circle, index) => {
        const step = index + 1;
        circle.classList.remove("active", "completed");

        if (step < stepNumber) {
          circle.classList.add("completed");
        } else if (step === stepNumber) {
          circle.classList.add("active");
        }
      });

      // Update content visibility
      document.querySelectorAll(".step-content").forEach((content, index) => {
        content.classList.remove("active");
        if (index + 1 === stepNumber) {
          content.classList.add("active");
        }
      });

      // Handle step-specific initialization
      this.handleStepEntry(stepNumber);

      // Scroll to top
      window.scrollTo({ top: 0, behavior: "smooth" });
    },

    handleStepEntry(stepNumber) {
      switch (stepNumber) {
        case 1:
          CameraModule.initialize();
          break;
        case 2:
          // Layout selection already initialized
          break;
        case 3:
          CaptureModule.initialize();
          break;
        case 4:
          CompositionModule.initialize();
          break;
        case 5:
          ExportModule.initialize();
          break;
      }
    },
  };

  // ============================================
  // ERROR HANDLING
  // ============================================
  window.addEventListener("error", (event) => {
    console.error("Global error:", event.error);
  });

  window.addEventListener("unhandledrejection", (event) => {
    console.error("Unhandled promise rejection:", event.reason);
  });

  // ============================================
  // APPLICATION INITIALIZATION
  // ============================================
  function initializeApp() {
    // Check browser support
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert(
        "Your browser does not support camera access. Please use a modern browser like Chrome, Firefox, Safari, or Edge.",
      );
      return;
    }

    // Initialize modules
    LayoutModule.initialize();
    NavigationModule.initialize();

    // Initialize camera on load
    CameraModule.initialize().then((success) => {
      if (success) {
        console.log("Photobooth initialized successfully");
      }
    });

    // Handle device changes
    navigator.mediaDevices.addEventListener("devicechange", () => {
      CameraModule.enumerateDevices();
    });

    // Setup camera controls
    document.getElementById("cameraSelect").addEventListener("change", (e) => {
      CameraModule.switchCamera(e.target.value);
    });

    document.querySelectorAll(".camera-switch-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const facingMode = btn.getAttribute("data-facing");
        CameraModule.switchFacingMode(facingMode);
      });
    });

    // Cleanup on page unload
    window.addEventListener("beforeunload", () => {
      CameraModule.stopCamera();
    });
  }

  // Start app when DOM is ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeApp);
  } else {
    initializeApp();
  }
})();
