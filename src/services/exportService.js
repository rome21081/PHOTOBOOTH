import { showMessage } from "../utils/dom.js";

export class ExportService {
  constructor({ cloudinaryService, qrService }) {
    this.cloudinaryService = cloudinaryService;
    this.qrService = qrService;
  }

  preparePreview(canvas, previewImage) {
    previewImage.src = canvas.toDataURL("image/jpeg", 0.9);
  }

  download(canvas, format) {
    const extension = format === "png" ? "png" : "jpg";
    const filename = `photobooth-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.${extension}`;

    canvas.toBlob(
      (blob) => {
        if (!blob) return;

        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
      },
      `image/${format}`,
      0.95,
    );
  }

  async publish(canvas, statusContainer) {
    const cloudinaryStatus = this.cloudinaryService.validate();
    if (!cloudinaryStatus.valid) {
      showMessage(
        statusContainer,
        "info",
        "Cloudinary is not configured",
        "Downloads are ready. Add your Cloudinary cloud name and unsigned upload preset to enable hosted links and QR codes.",
      );
      return;
    }

    showMessage(statusContainer, "info", "Publishing photo", "Uploading image to Cloudinary...");

    try {
      const upload = await this.cloudinaryService.uploadCanvas(canvas);
      this.renderPublishedState(statusContainer, upload.secureUrl);
      await this.qrService.render(statusContainer.querySelector("#cloudinaryQRCode"), upload.secureUrl);
    } catch (error) {
      showMessage(statusContainer, "error", "Publish failed", error.message);
    }
  }

  renderPublishedState(statusContainer, secureUrl) {
    statusContainer.innerHTML = `
      <div class="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-center text-emerald-950">
        <strong class="block font-semibold">Photo published</strong>
        <p class="mt-1 text-sm">Scan the QR code or open the secure Cloudinary link.</p>
        <div id="cloudinaryQRCode" class="mt-4 flex justify-center rounded-md bg-white p-4"></div>
        <a class="mt-3 block break-all text-xs font-medium text-emerald-800 underline" href="${secureUrl}" target="_blank" rel="noreferrer">
          ${secureUrl}
        </a>
      </div>
    `;
  }
}
