import { showMessage } from "../utils/dom.js";

export class ExportService {
  constructor({ cloudinaryService, qrService, publicBaseUrl = "" }) {
    this.cloudinaryService = cloudinaryService;
    this.qrService = qrService;
    this.publicBaseUrl = publicBaseUrl;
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

  async publish(canvas, statusContainer, options = {}) {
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

    showMessage(statusContainer, "info", "Publishing photo", "Uploading to Cloudinary and preparing the QR preview...");

    try {
      const upload = await this.cloudinaryService.uploadCanvas(canvas);
      const transformedUrl = this.cloudinaryService.buildTransformedUrl(upload, options);
      const shareUrl = this.buildShareUrl(transformedUrl, options);

      this.renderPublishedState(statusContainer, {
        originalUrl: upload.secureUrl,
        shareUrl,
        transformedUrl,
      });
      await this.qrService.render(statusContainer.querySelector("#cloudinaryQRCode"), shareUrl);
    } catch (error) {
      showMessage(statusContainer, "error", "Publish failed", error.message);
    }
  }

  buildShareUrl(imageUrl, options = {}) {
    const url = new URL("view.html", this.getShareBaseUrl());
    url.searchParams.set("image", imageUrl);
    url.searchParams.set("title", options.shareTitle || "YAKAP Memory");
    url.searchParams.set("subtitle", options.shareSubtitle || "ANNUAL YOUTH ASSEMBLY 2026");
    url.searchParams.set("theme", options.viewTheme || "light");
    return url.toString();
  }

  getShareBaseUrl() {
    if (this.publicBaseUrl) {
      return ensureTrailingSlash(this.publicBaseUrl);
    }

    return new URL("./", window.location.href).toString();
  }

  renderPublishedState(statusContainer, { shareUrl, transformedUrl, originalUrl }) {
    const isLocal = isLocalUrl(shareUrl);

    statusContainer.innerHTML = `
      <div class="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-center text-emerald-950">
        <strong class="block font-semibold">QR preview ready</strong>
        <p class="mt-1 text-sm">Scan the high-contrast QR code to open the responsive preview page.</p>
        ${isLocal ? '<p class="mt-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">This QR uses a local URL. For phones outside this computer, set PHOTOBOOTH_CONFIG.app.publicBaseUrl to your deployed or network URL.</p>' : ""}
        <img src="${transformedUrl}" alt="Styled Cloudinary preview" class="mt-4 max-h-64 w-full rounded-md border border-emerald-100 bg-white object-contain" loading="lazy" />
        <div id="cloudinaryQRCode" class="mt-4 flex justify-center"></div>
        <a class="mt-3 block break-all text-xs font-medium text-emerald-800 underline" href="${shareUrl}" target="_blank" rel="noreferrer">
          Open preview page
        </a>
        <details class="mt-3 text-left text-xs text-emerald-900">
          <summary class="cursor-pointer font-semibold">Link details</summary>
          <p class="mt-2 break-all"><strong>QR page:</strong> ${shareUrl}</p>
          <p class="mt-2 break-all"><strong>Styled image:</strong> ${transformedUrl}</p>
          <p class="mt-2 break-all"><strong>Original upload:</strong> ${originalUrl}</p>
        </details>
      </div>
    `;
  }
}

const ensureTrailingSlash = (value) => value.endsWith("/") ? value : `${value}/`;

const isLocalUrl = (value) => {
  try {
    const url = new URL(value);
    return ["localhost", "127.0.0.1", "0.0.0.0"].includes(url.hostname);
  } catch {
    return false;
  }
};
